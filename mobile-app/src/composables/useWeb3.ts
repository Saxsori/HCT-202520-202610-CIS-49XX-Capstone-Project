import { ref, onUnmounted } from 'vue';
import { ethers } from 'ethers';

const CONTRACT_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3';

const CONTRACT_ABI = [
  {
    "inputs": [],
    "name": "getMessage",
    "outputs": [{ "internalType": "string", "name": "", "type": "string" }],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [{ "internalType": "string", "name": "newMessage", "type": "string" }],
    "name": "setMessage",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "anonymous": false,
    "inputs": [{ "indexed": false, "internalType": "string", "name": "newMessage", "type": "string" }],
    "name": "MessageUpdated",
    "type": "event"
  }
];

// Separate type for history entries
export interface MessageHistory {
  message: string;
  blockNumber: number;
  txHash: string;
  index: number;
}

export function useWeb3() {
  const currentMessage = ref<string>('');
  const messageHistory = ref<MessageHistory[]>([]); // store history separately
  const loading = ref(false);
  const error = ref<string | null>(null);
  const isConnected = ref(false); // track connection status

  let provider: ethers.JsonRpcProvider | null = null;
  let contract: ethers.Contract | null = null;

  // ─── INIT ───────────────────────────────────────────────
  const initProvider = () => {
    try {
      provider = new ethers.JsonRpcProvider('http://localhost:8545');
      contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      isConnected.value = true;
      return true;
    } catch (err) {
      error.value = 'Failed to connect to blockchain';
      isConnected.value = false;
      console.error(err);
      return false;
    }
  };

  // Ensure provider is ready before any call
  const ensureConnected = () => {
    if (!contract || !provider) return initProvider();
    return true;
  };

  // ─── READ ────────────────────────────────────────────────
  const getMessage = async () => {
    if (!ensureConnected()) return;

    try {
      loading.value = true;
      error.value = null;
      currentMessage.value = await contract!.getMessage();
    } catch (err) {
      error.value = 'Failed to get message';
      console.error(err);
    } finally {
      loading.value = false;
    }
  };

  // ─── WRITE ───────────────────────────────────────────────
  const setMessage = async (newMessage: string, privateKey: string) => {
    if (!ensureConnected()) return;

    try {
      loading.value = true;
      error.value = null;

      const wallet = new ethers.Wallet(privateKey, provider!);
      const contractWithSigner = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, wallet);

      const tx = await contractWithSigner.setMessage(newMessage);
      await tx.wait(); // wait for block confirmation

      console.log('✅ Message updated! TX:', tx.hash);
    } catch (err) {
      error.value = 'Failed to set message';
      console.error(err);
      throw err;
    } finally {
      loading.value = false;
    }
  };

  // ─── HISTORY (load once on demand) ──────────────────────
  const loadMessageHistory = async () => {
    if (!ensureConnected()) return;

    try {
      const events = await contract!.queryFilter('MessageUpdated');

      messageHistory.value = events
        .filter((e): e is ethers.EventLog => e instanceof ethers.EventLog)
        .map((event, index) => ({
          index: index + 1,
          message: event.args.newMessage,
          blockNumber: event.blockNumber,
          txHash: event.transactionHash,
        }));

      console.log(`📜 Loaded ${messageHistory.value.length} past messages`);
    } catch (err) {
      error.value = 'Failed to load history';
      console.error(err);
    }
  };

  // ─── REAL-TIME LISTENER ──────────────────────────────────
  const listenToMessages = () => {
    if (!ensureConnected()) return;

    // Avoid duplicate listeners
    contract!.removeAllListeners('MessageUpdated');

    contract!.on('MessageUpdated', (newMessage: string, event: ethers.EventLog) => {
      console.log('📡 Live event received:', newMessage);

      // Update current message instantly
      currentMessage.value = newMessage;

      // Append to history without re-fetching everything
      messageHistory.value.push({
        index: messageHistory.value.length + 1,
        message: newMessage,
        blockNumber: event.blockNumber,
        txHash: event.transactionHash,
      });
    });
  };

  // ─── CLEANUP ─────────────────────────────────────────────
  const stopListening = () => {
    contract?.removeAllListeners('MessageUpdated');
  };

  onUnmounted(() => {
    stopListening();
  });

  return {
    // state
    currentMessage,
    messageHistory,
    loading,
    error,
    isConnected,
    // actions
    getMessage,
    setMessage,
    loadMessageHistory,
    listenToMessages,
    stopListening,
  };
}