// composables/useEnergySettlement.ts
import { ref, onUnmounted } from 'vue';
import { ethers } from 'ethers';

// Import ABI from compiled JSON file (adjust path as needed)
import energyTrackerArtifact from '@/contracts/EnergySettlement.json';
import deployment from '@/contracts/contract-address.json';
const CONTRACT_ADDRESS = deployment.EnergySettlement; // Ensure this matches the key in your contract-address.json

// Your deployed contract address
// const CONTRACT_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3';

// Extract the ABI array
const CONTRACT_ABI = energyTrackerArtifact.abi;

export interface EnergySettlement {
	from: string; // householdId (temporary, replace with address later)
	to: string; // householdId (temporary, replace with address later)
	amount: bigint;
	batchId?: number; // Optional: include batchId if available
	timestamp: Date;
}

export function toKwh(amount: bigint): number {
	return Number(ethers.formatUnits(amount, 18));
}

export function formatKwh(amount: bigint): string {
	const kwh = toKwh(amount);
	return kwh >= 1 ? `${kwh.toFixed(2)} kWh` : `${(kwh * 1000).toFixed(1)} Wh`;
}


export function useEnergySettlement() {
	const latestStatus = ref<EnergySettlement | null>(null);
	const loading = ref(false);
	const error = ref<string | null>(null);

	let provider: ethers.JsonRpcProvider | null = null;
	let contract: ethers.Contract | null = null;

  // Initialize provider and contract
  const initProvider = () => {
    try {
      provider = new ethers.JsonRpcProvider(import.meta.env.VITE_RPC_URL);
      contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      return true;
    } catch (err) {
      error.value = 'Failed to connect to blockchain';
      console.error(err);
      return false;
    }
  };

  // Listen to EnergySettlement events and log to console
const listenToEnergyEvents = () => {
  if (!contract && !initProvider()) return;

  contract!.on('EnergyTransferred', (
    from: string,
    to: string,
    amount: bigint,
    batchId: bigint,
    timestamp: bigint
  ) => {    const status: EnergySettlement = {
      from,
      to,
      amount,
      batchId: Number(batchId),
      timestamp: new Date(Number(timestamp) * 1000),
    };
    latestStatus.value = status;

    console.log('🔌 New Energy Event');
    console.log(`   From: ${from}`);
    console.log(`   To: ${to}`);
    console.log(`   Amount: ${amount.toString()} W`);
    console.log(`   Batch ID: ${status.batchId}`);
    console.log(`   Timestamp: ${status.timestamp.toLocaleString()}`);
  });
};

//   // Optional: fetch historical events (e.g., last 10)
//   const getHistoricalEvents = async (fromBlock: number = 0, toBlock: number = 'latest') => {
//     if (!contract) {
//       if (!initProvider()) return [];
//     }

//     try {
//       loading.value = true;
//       const filter = contract!.filters.EnergySettlement();
//       const events = await contract!.queryFilter(filter, fromBlock, toBlock);
//       const parsed = events.map((event) => {
//         if (event instanceof ethers.EventLog) {
//           const [from, to, amount, timestamp] = event.args;
//           return {
//             from: from as string,
//             to: to as string,
//             amount: amount as bigint,
//             timestamp: new Date(Number(timestamp) * 1000),
//             txHash: event.transactionHash,
//           };
//         }
//         return null;
//       }).filter(Boolean);
//       return parsed;
//     } catch (err: any) {
//       error.value = 'Failed to fetch historical events';
//       console.error(err);
//       return [];
//     } finally {
//       loading.value = false;
//     }
//   };

  // Stop listening
  const stopListening = () => {
    if (contract) {
      contract.removeAllListeners('EnergySettlement');
    }
  };

  // Clean up on component unmount
  onUnmounted(() => {
    stopListening();
  });

  return {
    latestStatus,
    loading,
    error,
    listenToEnergyEvents,
    // getHistoricalEvents,
    stopListening,
  };
}