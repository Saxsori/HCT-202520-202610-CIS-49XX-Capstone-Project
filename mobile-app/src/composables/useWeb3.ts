import { ref, onUnmounted } from 'vue';
import { ethers } from 'ethers';

// Your contract address (update after deployment)
const CONTRACT_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3';

// ABI from your contract
const CONTRACT_ABI = [
  {
    "inputs": [],
    "name": "getMessage",
    "outputs": [
      {
        "internalType": "string",
        "name": "",
        "type": "string"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "string",
        "name": "newMessage",
        "type": "string"
      }
    ],
    "name": "setMessage",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": false,
        "internalType": "string",
        "name": "newMessage",
        "type": "string"
      }
    ],
    "name": "MessageUpdated",
    "type": "event"
  }
];

export function useWeb3() {
  const currentMessage = ref<string>('');
  const loading = ref(false);
  const error = ref<string | null>(null);

  let provider: ethers.JsonRpcProvider | null = null;
  let contract: ethers.Contract | null = null;

  // Initialize provider and contract
  const initProvider = () => {
    try {
      // Connect to Hardhat local network
      provider = new ethers.JsonRpcProvider('http://localhost:8545');
      contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      return true;
    } catch (err) {
      error.value = 'Failed to connect to block-chain';
      console.error(err);
      return false;
    }
  };

  // Get current message from contract
  const getMessage = async () => {
    if (!contract) {
      if (!initProvider()) return;
    }

    try {
      loading.value = true;
      error.value = null;
      currentMessage.value = await contract!.getMessage();
    } catch (err: any) {
      error.value = 'Failed to get message';
      console.error(err);
    } finally {
      loading.value = false;
    }
  };

  // Set new message (requires private key)
  const setMessage = async (newMessage: string, privateKey: string) => {
    if (!provider) {
      if (!initProvider()) return;
    }

    try {
      loading.value = true;
      error.value = null;

      const wallet = new ethers.Wallet(privateKey, provider!);
      const contractWithSigner = new ethers.Contract(
        CONTRACT_ADDRESS,
        CONTRACT_ABI,
        wallet
      );

      const tx = await contractWithSigner.setMessage(newMessage);
      await tx.wait();
      
      console.log('Message updated successfully!');
    } catch (err: any) {
      error.value = 'Failed to set message';
      console.error(err);
      throw err;
    } finally {
      loading.value = false;
    }
  };

  // Listen for MessageUpdated events
  const listenToMessages = () => {
    if (!contract) {
      if (!initProvider()) return;
    }

    contract!.on('MessageUpdated', async (newMessage: string) => {
      console.log('Message updated event received:', newMessage);
    const events = await contract!.queryFilter('MessageUpdated');
    events.forEach((event, index) => {
		if (event instanceof ethers.EventLog) {
		console.log(`Change #${index + 1}:`);
		console.log(`  Message: ${event.args.newMessage}`);
		console.log(`  Block: ${event.blockNumber}`);
		console.log(`  Transaction: ${event.transactionHash}`);
		console.log('---');
		}
    });
      currentMessage.value = newMessage;
    });
  };

  // Stop listening to events
  const stopListening = () => {
    if (contract) {
      contract.removeAllListeners('MessageUpdated');
    }
  };

  // Cleanup on component unmount
  onUnmounted(() => {
    stopListening();
  });

  return {
    currentMessage,
    loading,
    error,
    getMessage,
    setMessage,
    listenToMessages,
    stopListening,
  };
}