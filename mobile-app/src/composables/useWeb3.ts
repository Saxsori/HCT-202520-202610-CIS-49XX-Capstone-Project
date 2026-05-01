// composables/useEnergyTracker.ts
import { ref, onUnmounted } from 'vue';
import { ethers } from 'ethers';

// Import ABI from compiled JSON file (adjust path as needed)
import energyTrackerArtifact from '@/contracts/EnergyTracker.json';
import deployment from '@/contracts/contract-address.json';
const CONTRACT_ADDRESS = deployment.EnergyTracker; // Ensure this matches the key in your contract-address.json

// Your deployed contract address
// const CONTRACT_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3';

// Extract the ABI array
const CONTRACT_ABI = energyTrackerArtifact.abi;

export interface EnergyStatus {
  generation: bigint;
  consumption: bigint;
  timestamp: Date;
}

export function useEnergyTracker() {
  const latestStatus = ref<EnergyStatus | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);

  let provider: ethers.JsonRpcProvider | null = null;
  let contract: ethers.Contract | null = null;

  // Initialize provider and contract
  const initProvider = () => {
    try {
      provider = new ethers.JsonRpcProvider('http://localhost:8545');
      contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      return true;
    } catch (err) {
      error.value = 'Failed to connect to blockchain';
      console.error(err);
      return false;
    }
  };

  // Listen to EnergyStatus events and log to console
  const listenToEnergyEvents = () => {
    if (!contract) {
      if (!initProvider()) return;
    }

    contract!.on('EnergyStatus', (generation: bigint, consumption: bigint, timestamp: bigint, event) => {
      const status: EnergyStatus = {
        generation,
        consumption,
        timestamp: new Date(Number(timestamp) * 1000),
      };
      latestStatus.value = status;

      // Print to console as requested
      console.log('🔌 New Energy Event');
      console.log(`   Generation: ${generation.toString()} W`);
      console.log(`   Consumption: ${consumption.toString()} W`);
      console.log(`   Timestamp: ${status.timestamp.toLocaleString()}`);
      console.log('-----------------------------');
    });

    console.log('Listening for EnergyStatus events...');
  };

  // Optional: fetch historical events (e.g., last 10)
  const getHistoricalEvents = async (fromBlock: number = 0, toBlock: number = 'latest') => {
    if (!contract) {
      if (!initProvider()) return [];
    }

    try {
      loading.value = true;
      const filter = contract!.filters.EnergyStatus();
      const events = await contract!.queryFilter(filter, fromBlock, toBlock);
      const parsed = events.map((event) => {
        if (event instanceof ethers.EventLog) {
          const [generation, consumption, timestamp] = event.args;
          return {
            generation: generation as bigint,
            consumption: consumption as bigint,
            timestamp: new Date(Number(timestamp) * 1000),
            txHash: event.transactionHash,
          };
        }
        return null;
      }).filter(Boolean);
      return parsed;
    } catch (err: any) {
      error.value = 'Failed to fetch historical events';
      console.error(err);
      return [];
    } finally {
      loading.value = false;
    }
  };

  // Stop listening
  const stopListening = () => {
    if (contract) {
      contract.removeAllListeners('EnergyStatus');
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
    getHistoricalEvents,
    stopListening,
  };
}