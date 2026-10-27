import { createClient } from 'redis';
import { env } from '../config/env';
import { ResolvedMatch } from '../types/trade-match.types';

export const redisClient = createClient({
	url: env.redisUrl
});

const PENDING_TTL = 24 * 3600; 

redisClient.on('error', err => console.error('Redis error:', err));
redisClient.on('connect', () => console.log('✅ Redis connected'));

export const connectRedis = () => redisClient.connect();

// Matching engine reads this sorted set
export function setNetEnergy(householdId: string, energy: number) {
	return redisClient.zAdd('energy:net', { score: energy, value: householdId });
}

export function getAllNetEnergy() {
	return redisClient.zRangeWithScores('energy:net', 0, -1);
}

export function getNetEnergybyHousehold(householdId: string) {
	return redisClient.zScore('energy:net', householdId);
}

export async function savePendingClaim(claimId: string, data: object): Promise<boolean> {
	const ok = await redisClient.set(`energy:pending-claim:${claimId}`, JSON.stringify(data), { EX: PENDING_TTL, NX: true });
	if (!ok) return false;
	await redisClient.zAdd('energy:pending-claims', { score: Date.now(), value: claimId });
	return true;
}

export async function takePendingClaim(claimId: string) {
	const raw = await redisClient.getDel(`energy:pending-claim:${claimId}`);
	await redisClient.zRem('energy:pending-claims', claimId);
	return raw ? JSON.parse(raw) : null;
}

export const countRecentPendingClaims = (withinMs: number) =>
  redisClient.zCount('energy:pending-claims', Date.now() - withinMs, '+inf');


export function getStalePendingClaimIds(olderThanMs: number) {
	return redisClient.zRangeByScore('energy:pending-claims', 0, Date.now() - olderThanMs);
}

export function getPendingClaim(claimId: string) {
	return redisClient.get(`energy:pending-claim:${claimId}`);
}

export function deletePendingClaim(claimId: string) {
	return redisClient.del(`energy:pending-claim:${claimId}`);
}

export function publishProductionClaim(claim: object) {
	return redisClient.publish('production:claims', JSON.stringify(claim));
}

// Retrieve all pending matches (as array of objects)
export async function getPendingMatches(): Promise<ResolvedMatch[]> {
    const data = await redisClient.get('energy:pending:matches');
    if (!data) return [];
    return JSON.parse(data);
}

// Save the entire pending matches array
export async function savePendingMatches(matches: ResolvedMatch[]): Promise<void> {
    await redisClient.set('energy:pending:matches', JSON.stringify(matches));
}

// Clear pending matches (after successful batch submission)
export async function clearPendingMatches(): Promise<void> {
    await redisClient.del('energy:pending:matches');
}

export async function removeNetEnergy(ids: string[]) {
	if (ids.length === 0) return;
	await redisClient.zRem('energy:net', ids);
}

export const setLastConsumption = (id: string, v: number) =>
  redisClient.set(`energy:consumption:${id}`, String(v), { EX: 600 });

export async function getLastConsumption(id: string) {
  const v = await redisClient.get(`energy:consumption:${id}`);
  return v ? Number(v) : 0;
}