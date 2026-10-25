import { writeGeneration, writeClaimEvent } from '../repositories/influx.repository';
import { sendEnergyUpdate } from '../sockets';
import { getNetEnergybyHousehold, takePendingClaim, setNetEnergy } from '../repositories/redis.repository';
import { minAttestorContractReader } from '../repositories/blockchain.repository';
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
	await writeClaimEvent(pending.householdId, ts, status, claimIdHex, pending.generation, reason);

	if (status === 'executed') {
		await writeGeneration(pending.householdId, pending.generation, ts);
		const current = Number((await getNetEnergybyHousehold(pending.householdId)) ?? 0);
		await setNetEnergy(pending.householdId, current + pending.generation);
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
const EXPIRY_MS = 10 * 60 * 1000; // epoch length + attestation time; must be < PENDING_TTL_SECONDS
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
				else { status = 'expired'; reason = 'no attestation within window'; }
 
				await finalizeClaim(id, status, reason);
			}
		} catch (err: any) {
			console.error('[Sweeper]', err.message);
		}
	}, SWEEP_EVERY_MS);
}
