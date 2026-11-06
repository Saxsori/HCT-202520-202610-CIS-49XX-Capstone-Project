import { ethers } from 'ethers';
import { EnergyUpdate } from '../types/energy.types';
import { currentEpoch, computeClaimId } from '../utils/claim';
import { resolveHouseholdIdToAddress } from '../repositories/wallet.repository';
import { minAttestorContractHttp } from '../repositories/blockchain.repository';
import { setNetEnergy, savePendingClaim, publishProductionClaim, markStepSeen, touchStep } from '../repositories/redis.repository';
import { queryHouseholdEnergy, queryHouseholdTotals, writeConsumption, writeUnattestedResidual } from '../repositories/influx.repository';
import { sendEnergyUpdate } from '../sockets';
import { finalizeClaim } from './claim.service';
import { STEP_SECONDS, CLAIM_EXPIRY_MS, toStepTs } from '../config/timing';
import { relayer } from '../repositories/relayer.repository';
import { revertReason } from '../utils/revert.decoder';

const POLL_MS = 1500;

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

	console.log(`[EnergyHub] ingested energy update for household=${householdId} consumption=${consumption} generation=${generation} timestamp=${ts.toISOString()}`);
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
			console.error('[EnergyHub] production claim failed:', err.message);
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
		console.warn(`[EnergyHub] claim ${claimId} already exists for this epoch, skipping`);
		throw new Error(`claim ${claimId} already pending`);
	}

	try {
		const walletUser = await resolveHouseholdIdToAddress(householdId);
		console.log('[EnergyHub]Resolved address:', walletUser.wallet_address);
		if (!walletUser) throw new Error(`No wallet user found for householdId=${householdId}`);

		await relayer.submitClaim(claimId, walletUser.wallet_address, generation);

		await publishProductionClaim({ claimId, householdId, amount: generation, epoch });
		console.log(`[EnergyHub][SUCCESS] claim submitted: ${claimId} household=${householdId} amount=${generation} epoch=${epoch}`);
		executeWhenApproved(claimId).catch(err => {
			console.error(`[EnergyHub][ERROR] executeWhenApproved failed for ${claimId} household=${householdId} amount=${generation} epoch=${epoch}:`, err.message);
		});
	} catch (err: any) {
		console.error(`[EnergyHub][ERROR] claim submission failed for ${claimId} household=${householdId} amount=${generation} epoch=${epoch}:`, err.message);
		await finalizeClaim(claimId, 'failed', err.shortMessage ?? err.message);
	}
}


export const getHouseholdHistory = (householdId: string, from: string) => queryHouseholdEnergy(householdId, from);

export const getHouseholdTotals = (householdId: string, start: Date, stop: Date) =>
	queryHouseholdTotals(householdId, start, stop);


// Does not depend on events: polls the chain over HTTP and executes the claim once approved.
async function executeWhenApproved(claimId: string) {
	const threshold = await minAttestorContractHttp.threshold();
	const deadline = Date.now() + CLAIM_EXPIRY_MS - 10_000;   // leave the rest to the sweeper
	let lastError: string | undefined;

	while (Date.now() < deadline) {
		const c = await minAttestorContractHttp.claims(claimId);
		if (c.executed) return finalizeClaim(claimId, 'executed');
		if (c.rejected) return finalizeClaim(claimId, 'rejected');
		if (c.approvalCount >= threshold) {
			try {
				await relayer.executeClaim(claimId);
			} catch (err: any) {
				lastError = revertReason(err);
				// if the execution fails, we will try again until the deadline, or the sweeper will resolve it
				console.warn(`[EnergyHub] executeClaim failed for ${claimId}: ${lastError}, will retry until deadline or sweeper resolves it`);
			}
			continue;
		}
		await new Promise(r => setTimeout(r, POLL_MS));
	}
	// otherwise the sweeper resolves it
	if (lastError) console.warn(`[EnergyHub] ${claimId} unresolved at deadline, last error: ${lastError}`);
}