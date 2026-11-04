import { createClient } from 'redis';
import { env } from '../config/env';
import { STATE_TTL_SECONDS } from '../config/timing';

export const redisClient = createClient({
	url: env.redisUrl
});

redisClient.on('error', err => console.error('Redis error:', err));
redisClient.on('connect', () => console.log('[EnergyHub]✅ Redis connected'));

export const connectRedis = () => redisClient.connect();

const STEPS_INDEX = 'energy:steps';
const netKey = (stepTs: number) => `energy:net:${stepTs}`;
const stepClaimsKey = (stepTs: number) => `energy:step-claims:${stepTs}`;


// ? ---------- steps ----------
// at-most-once per household and step. Returns false if this update is a duplicate.
// Returns true if this is the first update for this household and step.
// This is used to ensure that the matching engine only sees one update per household per step.
export async function markStepSeen(householdId: string, stepTs: number): Promise<boolean> {
	const r = await redisClient.set(`energy:seen:${stepTs}:${householdId}`, '1', { NX: true, EX: STATE_TTL_SECONDS });
	return r === 'OK';
}

// register that a step has data (keeps the first-seen time)
// touchStep is called by the matching engine to ensure that the step is in the index, even if no household has sent data for it yet.
// This is used to ensure that the matching engine only sees one update per household per step.
// this ensure that even if no household has sent data for a step, the step is still in the index and will be processed by the matching engine. 
// so in case the data is late, the step will still be processed and the matching engine will not miss it, 
// cuz it can be stored in the index for a while (STATE_TTL_SECONDS) until the data arrives.
export async function touchStep(stepTs: number) {
	await redisClient.zAdd(STEPS_INDEX, { score: Date.now(), value: String(stepTs) }, { NX: true });
}

// household net energy (generation - consumption) for one step
// expires after STATE_TTL_SECONDS which is usually 10 steps (10 minutes) to allow for late-arriving claims
export async function setNetEnergy(stepTs: number, householdId: string, net: number) {
	await redisClient.multi()
		.zAdd(netKey(stepTs), { score: net, value: householdId })
		.expire(netKey(stepTs), STATE_TTL_SECONDS)
		.zAdd(STEPS_INDEX, { score: Date.now(), value: String(stepTs) }, { NX: true })
		.exec();
}

// receive firstSeenBeforeMs which is usually Date.now() - CLOSE_DELAY_MS, to get steps that are due for matching
// returns an array of step timestamps (in ms) that are due for matching, sorted in ascending order
export async function getDueSteps(firstSeenBeforeMs: number): Promise<number[]> {
	const ids = await redisClient.zRangeByScore(STEPS_INDEX, 0, firstSeenBeforeMs);
	return ids.map(Number).sort((a, b) => a - b);
}

// atomic read + delete of one step
export async function takeStep(stepTs: number): Promise<{ value: string; score: number }[]> {
	const res = await redisClient.multi()
		.zRangeWithScores(netKey(stepTs), 0, -1)
		.del(netKey(stepTs))
		.zRem(STEPS_INDEX, String(stepTs))
		.exec();
	return (res[0] as unknown as { value: string; score: number }[]) ?? [];
}


// ? ---------- claims ----------
// pending claims are stored in a sorted set with the timestamp of when they were first seen as the score
// this allows the matching engine to find claims that have been pending for too long and resolve them from the chain state
// pending claims are also stored in a hash with the claim ID as the key and the claim data as the value
export async function savePendingClaim(claimId: string, data: { stepTs: number } & Record<string, unknown>): Promise<boolean> {
	const ok = await redisClient.set(`energy:pending-claim:${claimId}`, JSON.stringify(data), { EX: STATE_TTL_SECONDS, NX: true });
	if (!ok) return false;
	await redisClient.multi()
		.zAdd('energy:pending-claims', { score: Date.now(), value: claimId })
		.sAdd(stepClaimsKey(data.stepTs), claimId)
		.expire(stepClaimsKey(data.stepTs), STATE_TTL_SECONDS)
		.exec();
	return true;
}

// takePendingClaim removes the claim from the pending claims set and returns the claim data, or null if it was not found
// this is used by the matching engine to ensure that only one instance of the energyhub processes a claim.
// the claim data is stored in a hash with the claim ID as the key and the claim data as the value
export async function takePendingClaim(claimId: string) {
	const raw = await redisClient.getDel(`energy:pending-claim:${claimId}`);
	await redisClient.zRem('energy:pending-claims', claimId);
	return raw ? JSON.parse(raw) : null;
}

// atomic: the release of the step marker is separate from the claim data, so that the matching engine can ensure that only one instance of the energyhub processes a claim.
// This is used by the matching engine to ensure that only one instance of the energyhub processes a claim.
// it removes the claim ID from the set of claims associated with the step, and if that was the last claim for the step, it removes the step marker from the index.
export function releaseStepClaim (stepTs: number, claimId: string) {
	return redisClient.sRem(stepClaimsKey(stepTs), claimId);
}

// count how many pending claims are associated with a step. This is used by the matching engine to ensure that all claims for a step have been processed before releasing the step marker.
export function countStepClaims (stepTs: number) {
	return redisClient.sCard(stepClaimsKey(stepTs));
}

// get stale pending claim IDs that have been pending for longer than the given time. 
// This is used by the matching engine to find claims that have been pending for too long and resolve them from the chain state.
export function getStalePendingClaimIds(olderThanMs: number) {
	return redisClient.zRangeByScore('energy:pending-claims', 0, Date.now() - olderThanMs);
}

// publish a production claim to the 'production:claims' channel. 
// This is used by the matching engine to notify attesters that a new production claim has been submitted and needs to be processed. 
// The claim is serialized as a JSON string before being published.
export function publishProductionClaim(claim: object) {
	return redisClient.publish('production:claims', JSON.stringify(claim));
}
