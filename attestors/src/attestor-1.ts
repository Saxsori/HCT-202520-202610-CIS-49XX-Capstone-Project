import { createClient } from 'redis';
import { ethers } from 'ethers';
import EnergyMintAttestorAbi from './contracts/EnergyMintAttestor.json';
import { resolveHouseholdIdToAddress } from './claim-utils';
import deployment from './contracts/contract-address.json';


const CONTRACT_ADDRESS = deployment.MintAttestor;

// resolveHouseholdIdToAddress('HH-0359')
// 	.then(walletUser => {
//     	console.log('Resolved address:', walletUser);
// 	})
// 	.catch(error => {
//     	console.error('Failed to resolve household:', error);
// 	});

const MAX_JUMP_RATIO = 3.0;
const recentReadings = new Map<string, number>();

const provider = new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL!);
const wallet = new ethers.Wallet(process.env.WALLET_ADDRESS_1_PRIVATE_KEY!, provider);
const contract = new ethers.Contract(CONTRACT_ADDRESS, EnergyMintAttestorAbi.abi, wallet);


async function main() {

	const redisClient = createClient({
		url: 'redis://redis:6379'
	});
	await redisClient.connect();

	await redisClient.subscribe('production:claims', async (message) => {
		try {
			const { claimId, householdId, amount } = JSON.parse(message);

			console.log(`[INFO] Received claim: claimId=${claimId}, householdId=${householdId}, amount=${amount}`);
		} catch (error) {
			console.error('[ERROR] Failed to parse claim message:', error);
		}
		// Process the claim
	});

	console.log('[INFO] Listening for claims on Redis channel "production:claims"...');
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
