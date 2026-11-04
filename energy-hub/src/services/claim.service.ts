import { ethers } from 'ethers';
import { writeClaimEvent, writeUnattestedResidual } from '../repositories/influx.repository';
import { sendEnergyUpdate } from '../sockets';
import { takePendingClaim, releaseStepClaim, setNetEnergy, getStalePendingClaimIds } from '../repositories/redis.repository';
import { minAttestorContractHttp } from '../repositories/blockchain.repository';
import { CLAIM_EXPIRY_MS } from '../config/timing';
import { relayer } from '../repositories/relayer.repository';
import { revertReason } from '../utils/revert.decoder';


export type ClaimStatus = 'executed' | 'rejected' | 'expired' | 'failed';

// Finalize a claim by updating its status in InfluxDB and Redis, and sending an update to the matching engine
// This function is called when a claim has been processed on-chain or has expired, and we need to update the system state accordingly
// It takes the claim ID, the new status, and an optional reason for the status change
// in case of 'executed', it updates the net energy in Redis for the household and writes the generation to InfluxDB
// in case of 'rejected', 'expired', or 'failed', it writes an unattested residual to InfluxDB to reflect the unclaimed energy
// in all cases, it sends an energy update through the socket to notify clients of the claim status change
// finally, it releases the step claim in Redis to allow the matching engine to process the next step
export async function finalizeClaim(claimIdHex: string, status: ClaimStatus, reason?: string) {
	const pending = await takePendingClaim(claimIdHex);
	if (!pending) return; // already handled, or unknown

	const stepTs = Number(pending.stepTs);
	const stepDate  = new Date(stepTs);
	const generation = Number(pending.generation);
	const consumption  = Number(pending.consumption ?? 0);

	try {
		await writeClaimEvent(pending.householdId, stepDate, status, claimIdHex, generation, reason);
		// If the claim was executed, we update the net energy in Redis for the household and write the generation to InfluxDB
		// If the claim was rejected, expired, or failed, we write an unattested residual to InfluxDB to reflect the unclaimed energy
		if (status === 'executed')
			await setNetEnergy(stepTs, pending.householdId, generation - consumption);
		else
			await writeUnattestedResidual(pending.householdId, generation, consumption, stepDate);
		
		sendEnergyUpdate(pending.householdId, {
			householdId: pending.householdId,
			timestamp: stepDate.toISOString(),
			claimId: claimIdHex,
			status,
			...(status === 'executed' && { generation }),
		});
		console.log(`[EnergyHub][Claim] ${status} claim=${claimIdHex} household=${pending.householdId} step=${stepDate.toISOString()}`);
	} finally {
		// release AFTER the work, so the engine never reads the step before the net value is in Redis
		// This ensures that the matching engine does not process the step before the net energy value is updated in Redis, which could lead to incorrect matching results
		await releaseStepClaim(stepTs, claimIdHex);
	}
}


// Handles claims nobody finished (no votes, or events missed while the energyhub was down)
// the expiry length is 10 minutes
const SWEEP_EVERY_MS = Math.min(30_000, CLAIM_EXPIRY_MS);

// This function periodically checks for stale pending claims and finalizes them based on their on-chain status
// It ensures that claims that have not been executed or rejected within the expected time frame are marked as expired or failed
// This is important for maintaining the integrity of the claim processing system and ensuring that all claims are eventually resolved
export function startClaimSweeper() {
	setInterval(async () => {
		try {
			for (const id of await getStalePendingClaimIds(CLAIM_EXPIRY_MS)) {
				try {
					// the sweeper should read over HTTP, a dead websockert would make it miss events and never finalize claims
					const onchain = await minAttestorContractHttp.claims(id);
					let status: ClaimStatus;
					let reason: string | undefined;

					if (onchain.household === ethers.ZeroAddress) { status = 'failed'; reason = 'claim never reached the chain'; }
					else if (onchain.executed) status = 'executed';
					else if (onchain.rejected) status = 'rejected';
					else {
						// If the claim is neither executed nor rejected, we attempt to execute it on-chain
						// If the execution fails (e.g., due to timing constraints), we mark it as expired
						// This ensures that all claims are eventually resolved, even if they were not processed in time
						try {
							await relayer.executeClaim(id);
							status = 'executed';
						} catch (err: any) {
							status = 'expired'; reason = `not executable within window: ${revertReason(err)}`;
							console.log('[EnergyHub][Sweeper] on-chain state of expired claim', id, onchain, 'cause:', reason);
						}
					}
					await finalizeClaim(id, status, reason);
				} catch (error) {
					console.error('[EnergyHub][Sweeper] Error finalizing claim', id, error);
				}
			}
		} catch (err: any) {
			console.error('[EnergyHub][Sweeper]', err.message);
		}
	}, SWEEP_EVERY_MS);
}
