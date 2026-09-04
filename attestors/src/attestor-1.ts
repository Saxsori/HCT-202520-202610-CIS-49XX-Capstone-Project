import { createClient } from 'redis';
import { ethers } from 'ethers';
import EnergyMintAttestorAbi from './contracts/EnergyMintAttestor.json';
import EnergyTokenAbi from './contracts/EnergyToken.json';
import { resolveHouseholdIdToAddress } from './claim-utils';
import deployment from './contracts/contract-address.json';


const REDIS_URL = process.env.REDIS_URL || 'redis://redis:6379';

const EMA_CONTRACT_ADDRESS = deployment.EnergyMintAttestor;
const ET_CONTRACT_ADDRESS = deployment.EnergyToken;

// Define the maximum plausible kilowatt value, meaning any value above this is considered implausible and will be rejected.
// This is a safeguard to prevent processing claims with unreasonably high energy production values.
// The value should be within a reasonable range based on historical data and expected energy production for a household.
const MAX_PLAUSIBLE_KW = 15;
const MIN_PLAUSIBLE_KW = 0;

const provider = new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL!);
const baseWallet = new ethers.Wallet(process.env.WALLET_ADDRESS_1_PRIVATE_KEY!, provider);
const wallet = new ethers.NonceManager(baseWallet);

const minAttestorContract = new ethers.Contract(EMA_CONTRACT_ADDRESS, EnergyMintAttestorAbi.abi, wallet);
const tokenContract = new ethers.Contract(ET_CONTRACT_ADDRESS, EnergyTokenAbi.abi, wallet);

let queue: Promise<void> = Promise.resolve();


async function processClaim(message) {
	try {
		const { claimId, householdId, amount, epoch } = JSON.parse(message);
		
		console.log(`[INFO] Received claim: claimId=${claimId}, householdId=${householdId}, amount=${amount}, epoch=${epoch}`);

		if (amount < MIN_PLAUSIBLE_KW || amount > MAX_PLAUSIBLE_KW) {
			console.error(`[REJECTED] Claim amount ${amount} kW is outside the plausible range (${MIN_PLAUSIBLE_KW}-${MAX_PLAUSIBLE_KW} kW). ClaimId=${claimId}, HouseholdId=${householdId}`);
			return;
		}
	
		try {
			const walletUser = await resolveHouseholdIdToAddress(householdId);

			console.log('Resolved address:', walletUser.wallet_address);
			if (!walletUser) {
				console.error(`[ERROR] No wallet user found for householdId=${householdId}. Cannot approve claim.`);
				return;
			}

			const mintAmount = ethers.parseUnits(amount.toString(), 18);
			const mintData = tokenContract.interface.encodeFunctionData("mint", [walletUser.wallet_address, mintAmount]);
			console.log(`[INFO] Minting data prepared for claimId=${claimId}, householdId=${householdId}, amount=${amount}, epoch=${epoch}`);

			const tx1 = await minAttestorContract.submitClaim(claimId, walletUser.wallet_address, mintAmount, mintData);
			await tx1.wait();

			console.log(`[SUCCESS] Submitted energy claim: claimId=${claimId}, householdId=${householdId}, amount=${amount}, epoch=${epoch}, txHash=${tx1.hash}`);
			const tx = await minAttestorContract.approveClaim(claimId);
			await tx.wait();

			console.log(`[SUCCESS] Approved energy claim: claimId=${claimId}, householdId=${householdId}, amount=${amount}, txHash=${tx.hash}`);
		} catch (error) {
			console.error(`[ERROR] Failed to process claim:`, error);
		}

	} catch (error) {
		console.error('[ERROR] Failed to parse claim message:', error);
	}
}


async function main() {

	const redisClient = createClient({
		url: REDIS_URL
	});

	await redisClient.connect();

	await redisClient.subscribe('production:claims', async (message) => {
		queue = queue.then(() => processClaim(message)).catch(err => {
			console.error('[ERROR] Queue processing failed:', err);
		});
	});

	console.log('[INFO] Listening for claims on Redis channel "production:claims"...');
	await wallet.reset();
}


main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
