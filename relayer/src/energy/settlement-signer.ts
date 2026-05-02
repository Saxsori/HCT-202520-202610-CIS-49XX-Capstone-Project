import { ethers } from 'ethers';
import EnergySettlementAbi from '../contracts/EnergySettlement.json'; // Your contract's ABI
import deployment from '../contracts/contract-address.json';
const CONTRACT_ADDRESS = deployment.EnergySettlement; // Ensure this matches the key in your contract-address.json

const provider = new ethers.JsonRpcProvider('http://hardhat:8545'); // Connect to local blockchain (e.g., Hardhat, Ganache)
const privateKey = "0x689af8efa8c651a91ad287602527f3af2fe9f6501a7ac4b061667b5a93e037fd"; // Ensure this is securely stored in environment variables

const wallet = new ethers.Wallet(privateKey, provider);
const contract = new ethers.Contract(CONTRACT_ADDRESS, EnergySettlementAbi.abi, wallet);

function encodeTransfers(transfers: { from: string; to: string; amount: bigint }[]): string {
  const abiCoder = ethers.AbiCoder.defaultAbiCoder();

  // ✅ Map each object to a positional array [from, to, amount]
  const transferArrays = transfers.map(t => [t.from, t.to, t.amount]);

  return abiCoder.encode(['tuple(string,string,uint256)[]'], [transferArrays]);
}

export async function submitBatchForSettlement(matches: any[], matchesHash?: string) {
    // 1. Prepare transfer objects using household IDs directly (no address mapping yet)
    const transfers = matches.map(m => ({
        from: m.from,        // householdId string (e.g., "consumer_1")
        to: m.to,            // householdId string (e.g., "prosumer_2")
        amount: ethers.parseUnits(m.amount.toString(), 18), // 18 decimals placeholder
    }));

	// 2. Compute the correct batchHash using keccak256(abi.encode(transfers))
	const encoded = encodeTransfers(transfers);
	const correctHash = ethers.keccak256(encoded);
	console.log(`[Settlement] Computed keccak256 hash: ${correctHash}`);
    
	  // If a hash was provided from outside, check it matches (optional)
	if (matchesHash && matchesHash !== correctHash.slice(2)) {
		console.log('[Settlement] Provided hash does NOT match computed hash!');
	}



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
