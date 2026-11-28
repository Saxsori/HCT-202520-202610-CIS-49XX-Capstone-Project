import { createClient } from 'redis';
import { ethers } from 'ethers';
import EnergyMintAttestorAbi from './contracts/EnergyMintAttestor.json';
import deployment from './contracts/contract-address.json';


const REDIS_URL = process.env.REDIS_URL || 'redis://redis:6379';

const EMA_CONTRACT_ADDRESS = deployment.EnergyMintAttestor;

// Reject claims that have a jump in energy production that is too high compared to the previous claim. 
// This is a safeguard to prevent processing claims with unreasonably high energy production values, which could indicate an error or fraudulent activity. 
// The value should be within a reasonable range based on historical data and expected energy production for a household.
const MAX_JUMP_RATIO = 3.0;

const recentClaims = new Map<string, number>();

const provider = new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL!);
const baseWallet = new ethers.Wallet(process.env.WALLET_ADDRESS_2_PRIVATE_KEY!, provider);
const wallet = new ethers.NonceManager(baseWallet);

const minAttestorContract = new ethers.Contract(EMA_CONTRACT_ADDRESS, EnergyMintAttestorAbi.abi, wallet);

let queue: Promise<void> = Promise.resolve();


async function processClaim(message: string) {
	try {
		const { claimId, householdId, amount, epoch } = JSON.parse(message);
		
		console.log(`[Attestor 2][INFO] Received claim: claimId=${claimId}, householdId=${householdId}, amount=${amount}, epoch=${epoch}`);

		const previous = recentClaims.get(householdId);

		if (previous !== undefined && previous > 0) {
			const jumpRatio = amount / previous;
			if (jumpRatio > MAX_JUMP_RATIO) {
				console.error(`[Attestor 2][REJECTED] Claim amount ${amount} kW is an implausible jump from previous claim ${previous} kW (jump ratio: ${jumpRatio.toFixed(2)}). 
				ClaimId=${claimId}, HouseholdId=${householdId}`);
				return reject(claimId, `implausible jump from previous claim ${previous} kW (jump ratio: ${jumpRatio.toFixed(2)})`);
			}
		}

		try {
			const tx = await minAttestorContract.approveClaim(claimId);
			await tx.wait();
			console.log(`[Attestor 2][INFO] Claim approved: claimId=${claimId}, householdId=${householdId}`);
	
			recentClaims.set(householdId, amount);
			console.log(`[Attestor 2][INFO] Updated recent claims for householdId=${householdId}: ${amount} kW`);
		} catch (error) {
			console.error('[Attestor 2][ERROR] Failed to update recent claims:', error);
		}
	} catch (error) {
		console.error(`[Attestor 2][ERROR] Failed to process claim :`, error);
	}
}


async function reject(claimId: string, reason: string) {
	console.error(`[Attestor 2][REJECTED] ${claimId}: ${reason}`);
	try {
		const tx = await minAttestorContract.rejectClaim(claimId);
		await tx.wait();
	} catch (err) {
		console.error('[Attestor 2][ERROR] rejectClaim failed:', err);
	}
}


async function main () {
	const redisClient = createClient({
		url: REDIS_URL,
		socket: {
			reconnectStrategy: (retries, cause) => {
				console.error(`[Attestor 2][ERROR] Redis connection failed (attempt ${retries}):`, cause);
				if (retries >= 10) return new Error('Redis unreachable, giving up');
				return Math.min(retries * 200, 2000);
			},
		},
	});

	redisClient.on('error', (err) => console.error('[Attestor 2][REDIS ERROR]', err));
	redisClient.on('reconnecting', () => console.warn('[Attestor 2][REDIS] reconnecting...'));
	redisClient.on('ready', () => console.log('[Attestor 2][REDIS] ready'));


	await redisClient.connect();

	await redisClient.subscribe('production:claims', async (message) => {
		queue = queue.then(() => processClaim(message)).catch(err => {
			console.error('[Attestor 2][ERROR] Queue processing failed:', err);
		});
	});

	console.log('[Attestor 2][INFO] Listening for claims on Redis channel "production:claims"...');
	await wallet.reset();
}


main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
