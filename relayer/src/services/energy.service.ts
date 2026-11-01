import { ethers } from 'ethers';
import { EnergyUpdate } from '../types/energy.types';
import { currentEpoch, computeClaimId } from '../utils/claim';
import { resolveHouseholdIdToAddress } from '../repositories/wallet.repository';
import { relayerSigner, tokenContractWritter, minAttestorContractWritter, sendTx } from '../repositories/blockchain.repository';
import { setNetEnergy, savePendingClaim, publishProductionClaim, markStepSeen, touchStep } from '../repositories/redis.repository';
import { queryHouseholdEnergy, writeConsumption, writeUnattestedResidual } from '../repositories/influx.repository';
import { sendEnergyUpdate } from '../sockets';
import { finalizeClaim } from './claim.service';
import { STEP_SECONDS, toStepTs } from '../config/timing';


export async function ingestEnergyUpdate(update: EnergyUpdate): Promise<Date> {
	const { householdId, consumption, generation } = update;
	const ts = update.timestamp ? new Date(update.timestamp) : new Date();
	const stepTs = toStepTs(ts.getTime());
	const stepDate = new Date(stepTs);

	// at most one update per household and step
	if (!(await markStepSeen(householdId, stepTs))) {
		console.warn(`[Ingest] duplicate update for ${householdId} in step ${stepDate.toISOString()} ignored (is STEP_SECONDS the same as the simulator's?)`);
		return stepDate;
	}
	// touch the step so that the matching engine sees it, even if no household has sent data for it yet
	await touchStep(stepTs);

	console.log(`[Relayer] ingested energy update for household=${householdId} consumption=${consumption} generation=${generation} timestamp=${ts.toISOString()}`);
	// Always store the last consumption for the household, even if it's a prosumer, so we can compute residuals later
	await writeConsumption(householdId, consumption, stepDate, generation);
	sendEnergyUpdate(householdId, {
		householdId: householdId,
		consumption: consumption,
		timestamp: stepDate.toISOString(),
	});

	// ? production/surplus: we need to attest the energy surplus before sending it to any where else
	// ? consumption/deficit: we can send it to the matching engine now, no attestation needed
	if (generation > 0) {
		// producer: enters matching only after attestation (finalizeClaim), or gets a no-P2P residual
		try {
			// Submit a production claim to the EnergyMintAttestor contract for the prosumer's generated energy.
			await submitProductionClaim(update, stepTs);
		} catch (err: any) {
			// If the claim submission fails, we log the error and write an unattested residual to InfluxDB
			console.error('[Relayer] production claim failed:', err.message);
			await writeUnattestedResidual(householdId, generation, consumption, stepDate);
		}
	} else {
		// consumer (or producer at night): pure deficit, enters matching now
		await setNetEnergy(stepTs, householdId, generation - consumption);
	}
	return stepDate;
}


async function submitProductionClaim(update: EnergyUpdate, stepTs: number) {
	const { householdId, generation, consumption } = update;
	const epoch = currentEpoch(stepTs, STEP_SECONDS);
	const claimId = computeClaimId(householdId, epoch);

	// Save the pending claim in Redis to prevent duplicate submissions for the same epoch.
	// If a claim for this household and epoch already exists, we skip the submission to avoid conflicts.
	const saved = await savePendingClaim(claimId, { 
		householdId, generation, consumption, stepTs 
	});
	if (!saved) {
		console.warn(`[Relayer] claim ${claimId} already exists for this epoch, skipping`);
		throw new Error(`claim ${claimId} already pending`);
	}

	try {
		const walletUser = await resolveHouseholdIdToAddress(householdId);
		console.log('Resolved address:', walletUser.wallet_address);
		if (!walletUser) throw new Error(`No wallet user found for householdId=${householdId}`);

		const mintAmount = ethers.parseUnits(generation.toString(), 18);
		const mintData = tokenContractWritter.interface.encodeFunctionData('mint', [walletUser.wallet_address, mintAmount]);
		console.log(`[INFO] Minting data prepared for claimId=${claimId}, householdId=${update.householdId}, amount=${update.generation}, epoch=${epoch}`);
		
		// Submit the claim to the EnergyMintAttestor contract using the relayer's signer. The transaction is sent and we wait for it to be confirmed on the blockchain.
		const receipt = await sendTx(async () => {
			const t = await minAttestorContractWritter.submitClaim(claimId, walletUser.wallet_address, mintAmount, mintData);
			return await t.wait();
		});

		await publishProductionClaim({ claimId, householdId, amount: generation, epoch });
		console.log(`[Relayer][SUCCESS] claim submitted: ${claimId} household=${householdId} amount=${generation} epoch=${epoch} tx=${receipt.hash}`);
	} catch (err: any) {
		relayerSigner.reset(); // resync nonce after a failed tx
		console.error(`[Relayer][ERROR] claim submission failed for ${claimId} household=${householdId} amount=${generation} epoch=${epoch}:`, err.message);
		await finalizeClaim(claimId, 'failed', err.shortMessage ?? err.message);
	}
}

export const getHouseholdHistory = (householdId: string, from: string) => queryHouseholdEnergy(householdId, from);
