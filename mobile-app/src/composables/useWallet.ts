import { ref } from 'vue';
import { ethers } from 'ethers';
import { EthereumProvider } from '@walletconnect/ethereum-provider';

const address = ref<string | null>(null);
const isConnected = ref(false);
let provider: any = null;
let ethersProvider: ethers.BrowserProvider | null = null;


export function useWallet() {

	async function connect() {
		if (typeof window !== 'undefined' && (window as any).ethereum) {
			provider = (window as any).ethereum;
			await provider.request({ method: 'eth_requestAccounts' });
		} else {
			provider = await EthereumProvider.init({
				projectId: '9a7289de33fc96dd19454e8700416fb2',
				chains: [97],
				showQrModal: true,
				methods: ['eth_sendTransaction', 'personal_sign', 'eth_sign'],
			});
			await provider.enable();
		}

		ethersProvider = new ethers.BrowserProvider(provider);
		const signer = await ethersProvider.getSigner();
		address.value = await signer.getAddress();
		isConnected.value = true;

		provider.removeAllListeners?.('accountsChanged');
		provider.removeAllListeners?.('disconnect');

		provider.on('accountsChanged', async (accounts: string[]) => {
			address.value = accounts[0] ?? null;
			isConnected.value = !!accounts[0];
		});

		provider.on?.('disconnect', () => {
			console.log('Disconnected from wallet');
            disconnect();
        });
	}

	async function disconnect() {
		if (provider?.disconnect) await provider.disconnect();
		address.value = null;
		isConnected.value = false;
		provider = null;
		ethersProvider = null;
	}

	async function getSigner() {
		if (!ethersProvider) throw new Error('Wallet not connected');
		return ethersProvider.getSigner();
	}

	return { address, isConnected, connect, disconnect, getSigner };
}