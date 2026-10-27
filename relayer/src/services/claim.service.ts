import { writeGeneration, writeClaimEvent, writeUnattestedResidual } from '../repositories/influx.repository';
import { sendEnergyUpdate } from '../sockets';
import { getNetEnergybyHousehold, takePendingClaim, setNetEnergy } from '../repositories/redis.repository';
import { minAttestorContractReader, minAttestorContractWritter, sendTx } from '../repositories/blockchain.repository';
import { ethers } from 'ethers';


export type ClaimStatus = 'executed' | 'rejected' | 'expired' | 'failed';

// Finalize a claim by updating its status in InfluxDB and Redis, and sending an update to the matching engine
// This function is called when a claim has been executed, rejected, expired, or failed
// It ensures that the claim's status is recorded in InfluxDB for historical tracking, and updates the net energy in Redis if the claim was executed
// It also sends an update to the matching engine to inform it of the claim's final status, allowing it to adjust its matching logic accordingly
// The function takes the claim ID, the final status, and an optional reason for rejection or failure
// The function first checks if the claim is still pending in Redis, and if so, it writes the claim event to InfluxDB with the appropriate status and reason
// If the claim was executed, it also updates the net energy in Redis for the household and writes the generation to InfluxDB
// Finally, it sends an energy update to the matching engine with the final status of the claim
export async function finalizeClaim(claimIdHex: string, status: ClaimStatus, reason?: string) {
	const pending = await takePendingClaim(claimIdHex);
	if (!pending) return; // already handled, or unknown

	const ts = new Date(pending.timestamp);
	const cons = Number(pending.consumption ?? 0);
	await writeClaimEvent(pending.householdId, ts, status, claimIdHex, pending.generation, reason);

	// If the claim was executed, we update the net energy in Redis for the household and write the generation to InfluxDB
	// If the claim was rejected, expired, or failed, we write an unattested residual to InfluxDB to reflect the unclaimed energy
	if (status === 'executed') {
		await writeGeneration(pending.householdId, pending.generation, ts);
		await setNetEnergy(pending.householdId, pending.generation - cons);
	} else {
		await writeUnattestedResidual(pending.householdId, pending.generation, cons, ts);
	}

	sendEnergyUpdate(pending.householdId, {
		householdId: pending.householdId,
		timestamp: pending.timestamp,
		claimId: claimIdHex,
		status,
		...(status === 'executed' && { generation: pending.generation }),
	});
	console.log(`[Claim] ${status} claim=${claimIdHex} household=${pending.householdId} generation=${pending.generation}`);
}


// Handles claims nobody finished (no votes, or events missed while the relayer was down)
// the expiry length is 10 minutes
const EXPIRY_MS = 2 * 60 * 1000; // This is the time after which a pending claim is considered stale and will be swept by the sweeper function.
const SWEEP_EVERY_MS = 60 * 1000;

// This function periodically checks for stale pending claims and finalizes them based on their on-chain status
// It ensures that claims that have not been executed or rejected within the expected time frame are marked as expired or failed
// This is important for maintaining the integrity of the claim processing system and ensuring that all claims are eventually resolved
export function startClaimSweeper() {
	setInterval(async () => {
		try {
			const { getStalePendingClaimIds } = await import('../repositories/redis.repository');
			for (const id of await getStalePendingClaimIds(EXPIRY_MS)) {
				const onchain = await minAttestorContractReader.claims(id);
 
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
						// const tx = await minAttestorContractWritter.executeClaim(id);
						await sendTx(async () => {
							const t = await minAttestorContractWritter.executeClaim(id);
							await t.wait();
						});

						// await tx.wait();
						status = 'executed';
					} catch {
						status = 'expired'; reason = 'not executable within window';
						console.log('[Sweeper] on-chain state of expired claim', id, onchain);
					}
				}
 
				await finalizeClaim(id, status, reason);
			}
		} catch (err: any) {
			console.error('[Sweeper]', err.message);
		}
	}, SWEEP_EVERY_MS);
}
