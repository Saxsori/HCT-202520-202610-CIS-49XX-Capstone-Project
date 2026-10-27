import { ethers } from 'ethers';
import { env } from '../config/env';
import { EnergyUpdate } from '../types/energy.types';
import { currentEpoch, computeClaimId } from '../utils/claim';
import { resolveHouseholdIdToAddress } from '../repositories/wallet.repository';
import { relayerSigner, tokenContractWritter, minAttestorContractWritter, sendTx } from '../repositories/blockchain.repository';
import { setNetEnergy, savePendingClaim, publishProductionClaim } from '../repositories/redis.repository';
import { queryHouseholdEnergy, writeConsumption, writeUnattestedResidual } from '../repositories/influx.repository';
import { sendEnergyUpdate } from '../sockets';
import { finalizeClaim } from './claim.service';


export async function ingestEnergyUpdate(update: EnergyUpdate): Promise<Date> {
	const ts = update.timestamp ? new Date(update.timestamp) : new Date();
	const isProsumer = update.generation > 0;

	// If the household is not a prosumer (i.e., it does not generate energy), we update its net energy in Redis to reflect its consumption.
	if (!isProsumer) await setNetEnergy(update.householdId, -update.consumption);
	console.log(`[Relayer] ingested energy update for household=${update.householdId} consumption=${update.consumption} generation=${update.generation} timestamp=${ts.toISOString()}`);
	// Always store the last consumption for the household, even if it's a prosumer, so we can compute residuals later
	await writeConsumption(update.householdId, update.consumption, ts, update.generation);
	sendEnergyUpdate(update.householdId, {
		householdId: update.householdId,
		consumption: update.consumption,
		timestamp: ts.toISOString(),
	});

	// ? production/surplus: we need to attest the energy surplus before sending it to any where else
	if (isProsumer) {
		try {
			// Submit a production claim to the EnergyMintAttestor contract for the prosumer's generated energy.
			await submitProductionClaim(update, ts);
		} catch (err: any) {
			// If the claim submission fails, we log the error and write an unattested residual to InfluxDB
			console.error('[Relayer] production claim failed:', err.message);
			await writeUnattestedResidual(update.householdId, update.generation, update.consumption, ts);
		}
	}
	return ts;
}

async function submitProductionClaim(update: EnergyUpdate, ts: Date) {
	const { householdId, generation } = update;
	const epoch = currentEpoch(ts.getTime(), env.epochIntervalSeconds);
	const claimId = computeClaimId(householdId, epoch);

	const walletUser = await resolveHouseholdIdToAddress(householdId);
	console.log('Resolved address:', walletUser.wallet_address);

	if (!walletUser) throw new Error(`No wallet user found for householdId=${householdId}`);

	// Save the pending claim in Redis to prevent duplicate submissions for the same epoch.
	// If a claim for this household and epoch already exists, we skip the submission to avoid conflicts.
	const saved = await savePendingClaim(claimId, {
		householdId, generation, consumption: update.consumption, timestamp: ts.toISOString()
	});
	if (!saved) {
		console.warn(`[Relayer] claim ${claimId} already exists for this epoch, skipping`);
		return;
	}

	const mintAmount = ethers.parseUnits(generation.toString(), 18);
	const mintData = tokenContractWritter.interface.encodeFunctionData('mint', [walletUser.wallet_address, mintAmount]);
	console.log(`[INFO] Minting data prepared for claimId=${claimId}, householdId=${update.householdId}, amount=${update.generation}, epoch=${epoch}`);

	try {
		// Submit the claim to the EnergyMintAttestor contract using the relayer's signer. The transaction is sent and we wait for it to be confirmed on the blockchain.
		const tx = await sendTx(async () => {
			const t = await minAttestorContractWritter.submitClaim(claimId, walletUser.wallet_address, mintAmount, mintData);
			await t.wait();
			return t;
		});
	
		console.log(`[SUCCESS] claim submitted: ${claimId} household=${householdId} amount=${generation} epoch=${epoch} tx=${tx.hash}`);
	} catch (err:any) {
		relayerSigner.reset(); // resync nonce after a failed tx
		await finalizeClaim(claimId, 'failed', err.shortMessage ?? err.message);
		throw err;
	}

	// ! we can use the resolved wallet address to send the claim to the matching engine or other services that require the Ethereum address instead of the household ID
	// ! better so we don't have to resolve the household ID to an address again in the attestor
	await publishProductionClaim({ claimId, householdId, amount: generation, epoch });
	console.log(`[Relayer] published production claim ${claimId} for ${update.householdId}: ${update.generation}kW, epoch: ${epoch}`);
}

export const getHouseholdHistory = (householdId: string, from: string) =>
	queryHouseholdEnergy(householdId, from);
