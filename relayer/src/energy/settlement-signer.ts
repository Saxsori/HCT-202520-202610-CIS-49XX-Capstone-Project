import { ethers } from 'ethers';
import EnergySettlementAbi from '../contracts/EnergySettlement.json';
import deployment from '../contracts/contract-address.json';
import { encodeTransfers } from './commitment-algo';

const CONTRACT_ADDRESS = deployment.EnergySettlement;

const provider = new ethers.JsonRpcProvider('http://hardhat:8545');
const privateKey = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"; // Ensure this is securely stored in environment variables

const wallet = new ethers.Wallet(privateKey, provider);
const contract = new ethers.Contract(CONTRACT_ADDRESS, EnergySettlementAbi.abi, wallet);



export async function submitBatchForSettlement(matches: any[], matchesHash?: string) {
    // 1. Prepare transfer objects using household IDs directly (no address mapping yet)
	// The transfers array is constructed by mapping over the matches and creating an object for each match that includes the from household ID, to household ID, and the amount of energy being transferred.
	// The amount is converted to a BigInt using ethers.parseUnits, which allows us to handle large numbers and ensure that the amount is represented in the correct format for on-chain transactions (e.g., with 18 decimals).
    const transfers = matches.map(m => ({
		// ! here we should ideally resolve household IDs to Ethereum addresses, but for now we are using the household IDs directly as placeholders.
		// householdId string (e.g., "consumer_1")
        from: m.from,
		// householdId string (e.g., "prosumer_2")
        to: m.to,  
        // amount: ethers.parseUnits(m.amount.toString(), 18), // 18 decimals placeholder
		amount: BigInt(Math.round(m.amount)), // ← plain watts, no scaling

    }));

	// 2. Compute the correct batchHash using keccak256(abi.encode(transfers))
	// The batch hash is computed by first encoding the transfers using the encodeTransfers function, which formats the data according to the expected structure for the smart contract.
	// Then, we compute the keccak256 hash of the encoded data using ethers.keccak256, which gives us a unique identifier for this batch of matches.
	// This hash can be used for on-chain verification to ensure that the batch of matches we are submitting is consistent and has not been tampered with.
	const encoded = encodeTransfers(transfers);
	const correctHash = ethers.keccak256(encoded);
	console.log(`[Settlement] Computed keccak256 hash: ${correctHash}`);
    
	  // If a hash was provided from outside, check it matches (optional)
	if (matchesHash && matchesHash !== correctHash.slice(2)) {
		console.log('[Settlement] Provided hash does NOT match computed hash!');
	}

	// 3. Send the batch and its hash to the settlement module
	// The submitBatchForSettlement function is responsible for sending the batch of matches to the settlement module, which will handle the on-chain settlement process.
	// We call the settleBatch function on the contract, passing in the encoded transfers and the computed hash.
	// The transaction is sent using the wallet connected to our provider, and we wait for the transaction to be confirmed on the blockchain before proceeding.

    try {
    	const tx = await contract.settleBatch(transfers, correctHash);
        console.log(`[Settlement] Transaction sent: ${tx.hash}`);
        
        const receipt = await tx.wait();
        console.log(`[Settlement] Transaction confirmed in block ${receipt.blockNumber}`);
        
        // TODO: After implementing address mapping, uncomment and use:
        // const batchId = receipt.events?.find(e => e.event === 'BatchSettled')?.args?.batchId;
        // await logSettledBatch(batchId, matchesHash, matches, tx.hash);

    } catch (error) {
        console.error('[Settlement] Failed:', error);
    }
}

// TODO: Implement householdId -> ethereum address mapping
// async function resolveIdToAddress(householdId: string): Promise<string> {
//     // Example: look up from a database or mapping contract
//     return address;
// }

// TODO: Store settled batches in your own DB
// async function logSettledBatch(batchId: number, hash: string, matches: any[], txHash: string) {
//     // Store batchId, matches, txHash, etc.
// }


