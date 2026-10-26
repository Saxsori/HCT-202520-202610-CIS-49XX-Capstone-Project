import { ethers } from 'ethers';
import { env } from '../config/env';
import { EnergyUpdate } from '../types/energy.types';
import { currentEpoch, computeClaimId } from '../utils/claim';
import { resolveHouseholdIdToAddress } from '../repositories/wallet.repository';
import { relayerSigner, tokenContractWritter, minAttestorContractWritter } from '../repositories/blockchain.repository';
import { setNetEnergy, savePendingClaim, publishProductionClaim, setLastConsumption } from '../repositories/redis.repository';
import { queryHouseholdEnergy, writeConsumption } from '../repositories/influx.repository';
import { sendEnergyUpdate } from '../sockets';
import { finalizeClaim } from './claim.service';


export async function ingestEnergyUpdate(update: EnergyUpdate): Promise<Date> {
	const ts = update.timestamp ? new Date(update.timestamp) : new Date();
	const isProsumer = update.generation > 0;

	if (isProsumer) {
		// Prosumer: don't send to matching yet. Just remember the consumption.
		// The Minted listener will compute net = generation - consumption after attestation.
		await setLastConsumption(update.householdId, update.consumption);
	} else {
		// Consumer: no attestation needed, enters matching now as a pure deficit.
		await setNetEnergy(update.householdId, -update.consumption);
	}
	// ? consumption/deficit: no attestation needed, we can send it to the matching engine directly
	// Update net energy in Redis sorted set for matching engine
	// The score is negative consumption to prioritize households with lower consumption in the matching engine
	// This allows the matching engine to efficiently find households with surplus energy to match with those in need
	// The householdId is used as the value in the sorted set, allowing us to quickly retrieve the household with the lowest consumption when needed
	// Using a sorted set in Redis provides O(log(N)) complexity for insertion and retrieval, making it efficient for real-time energy matching scenarios
	await writeConsumption(update.householdId, update.consumption, ts, update.generation > 0 ? undefined : 0);
	sendEnergyUpdate(update.householdId, {
		householdId: update.householdId,
		consumption: update.consumption,
		timestamp: ts.toISOString(),
	});

	// ? production/surplus: we need to attest the energy surplus before sending it to any where else
	if (isProsumer) {
		try {
			await submitProductionClaim(update, ts);
		} catch (err: any) {
			console.error('[Relayer] production claim failed:', err.message);
			// Claim failed, so no Minted event will come. Count the household as a pure deficit instead.
			await setNetEnergy(update.householdId, -update.consumption);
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

	const saved = await savePendingClaim(claimId, { householdId, generation, timestamp: ts.toISOString() });
	if (!saved) {
		console.warn(`[Relayer] claim ${claimId} already exists for this epoch, skipping`);
		return;
	}

	const mintAmount = ethers.parseUnits(generation.toString(), 18);
	const mintData = tokenContractWritter.interface.encodeFunctionData('mint', [walletUser.wallet_address, mintAmount]);
	console.log(`[INFO] Minting data prepared for claimId=${claimId}, householdId=${update.householdId}, amount=${update.generation}, epoch=${epoch}`);

	try {
		const tx = await minAttestorContractWritter.submitClaim(claimId, walletUser.wallet_address, mintAmount, mintData);
		await tx.wait();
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

