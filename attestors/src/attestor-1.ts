import { createClient } from 'redis';
import { ethers } from 'ethers';
import EnergyMintAttestorAbi from './contracts/EnergyMintAttestor.json';
import { resolveHouseholdIdToAddress } from './claim-utils';
import deployment from './contracts/contract-address.json';


const REDIS_URL = process.env.REDIS_URL || 'redis://redis:6379';

const EMA_CONTRACT_ADDRESS = deployment.EnergyMintAttestor;

// Define the maximum plausible kilowatt value, meaning any value above this is considered implausible and will be rejected.
// This is a safeguard to prevent processing claims with unreasonably high energy production values.
// The value should be within a reasonable range based on historical data and expected energy production for a household.
const MAX_PLAUSIBLE_KW = 15;
const MIN_PLAUSIBLE_KW = 0;

const provider = new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL!);
const baseWallet = new ethers.Wallet(process.env.WALLET_ADDRESS_1_PRIVATE_KEY!, provider);
const wallet = new ethers.NonceManager(baseWallet);

const minAttestorContract = new ethers.Contract(EMA_CONTRACT_ADDRESS, EnergyMintAttestorAbi.abi, wallet);

let queue: Promise<void> = Promise.resolve();


async function processClaim(message: string) {
	let parsed: any;
	try {
		parsed = JSON.parse(message);
	} catch (error) {
		console.error('[Attestor 1][ERROR] Failed to parse claim message:', error);
		return;
	}

	const { claimId, householdId, amount, epoch } = parsed;

	console.log(`[Attestor 1][INFO] Received claim: claimId=${claimId}, householdId=${householdId}, amount=${amount}, epoch=${epoch}`);


	try {
		// Fetch the on-chain claim data for the given claimId
		// This is necessary to verify that the claim exists and to check its status 
		// before proceeding with approval or rejection.
		const onchain = await minAttestorContract.claims(claimId);
		if (onchain.household === ethers.ZeroAddress) {
			console.error(`[Attestor 1][ERROR] claim ${claimId} does not exist on-chain, ignoring`);
			return;
		}
		if (onchain.executed || onchain.rejected) return;
		if (await minAttestorContract.hasAttested(claimId, baseWallet.address)) return;

		if (!Number.isFinite(amount) || amount < MIN_PLAUSIBLE_KW || amount > MAX_PLAUSIBLE_KW) {
			console.error(`[Attestor 1][REJECTED] Claim amount ${amount} kW is outside the plausible range (${MIN_PLAUSIBLE_KW}-${MAX_PLAUSIBLE_KW} kW). ClaimId=${claimId}, HouseholdId=${householdId}`);
			return reject(claimId, `amount ${amount} outside plausible range`);
		}

		const walletUser = await resolveHouseholdIdToAddress(householdId);
		console.log('[Attestor 1][INFO] Resolved address:', walletUser.wallet_address);
		if (!walletUser) {
			console.error(`[Attestor 1][ERROR] No wallet user found for householdId=${householdId}. Cannot approve claim.`);
			return reject(claimId, `no wallet user found for householdId=${householdId}`)	;
		}

		const onchainKw = Number(ethers.formatUnits(onchain.energyAmount, 18));
		if (
			onchain.household.toLowerCase() !== walletUser.wallet_address.toLowerCase() ||
			Math.abs(onchainKw - amount) > 1e-9
		) {
			return reject(claimId, 'on-chain claim does not match published claim');
		}

		const tx = await minAttestorContract.approveClaim(claimId);
		await tx.wait();

		console.log(`[Attestor 1][SUCCESS] Approved energy claim: claimId=${claimId}, householdId=${householdId}, amount=${amount}, txHash=${tx.hash}`);
	} catch (error) {
		wallet.reset();
		console.error(`[Attestor 1][ERROR] Failed to process claim:`, error);
	}
}


async function reject(claimId: string, reason: string) {
	console.error(`[Attestor 1][REJECTED] claimId=${claimId}: ${reason}`);
	try {
		const tx = await minAttestorContract.rejectClaim(claimId);
		await tx.wait();
	} catch (err) {
		wallet.reset(); // resync nonce after a failed tx
		console.error(`[Attestor 1][ERROR] rejectClaim failed:`, err);
	}
}


async function main() {

	const redisClient = createClient({
		url: REDIS_URL,
		socket: {
			reconnectStrategy: (retries, cause) => {
				console.error(`[Attestor 1][ERROR] Redis connection failed (attempt ${retries}):`, cause);
				if (retries >= 10) return new Error('Redis unreachable, giving up');
				return Math.min(retries * 200, 2000);
			},
		},
	});

	redisClient.on('error', (err) => console.error('[Attestor 1][REDIS ERROR]', err));
	redisClient.on('reconnecting', () => console.warn('[Attestor 1][REDIS] reconnecting...'));
	redisClient.on('ready', () => console.log('[Attestor 1][REDIS] ready'));
	
	await redisClient.connect();

	await redisClient.subscribe('production:claims', async (message) => {
		console.log('[Attestor 1][INFO] Received claim from Redis:', message);
		queue = queue.then(() => processClaim(message)).catch(err => {
			console.error('[Attestor 1][ERROR] Queue processing failed:', err);
		});
	});

	console.log('[Attestor 1][INFO] Listening for claims on Redis channel "production:claims"...');
	await wallet.reset();
}




main().catch((error) => {
	console.error('[Attestor 1][FAIL] Main function failed:', error);
	process.exitCode = 1;
});
