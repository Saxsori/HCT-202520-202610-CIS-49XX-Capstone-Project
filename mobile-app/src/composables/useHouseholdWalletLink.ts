import { useWallet } from './useWallet';
type WalletCreate = {
	householdId: string;
	address: string;
	signature: string;
};
type WalletUser = {
	id: number;
	wallet_address: string;
	household_id: string;
};

const VITE_ADMIN_API_URL = import.meta.env.VITE_ADMIN_API_URL;
const WALLET_SIGNATURE_MESSAGE = import.meta.env.VITE_WALLET_SIGNATURE_MESSAGE;

export function useHouseholdWalletLink() {
    const { address, getSigner } = useWallet();

	async function getWalletAddressbyHousehold(householdId: string) {
		const res = await fetch(`${VITE_ADMIN_API_URL}/wallet/${householdId}`, {
			method: 'GET',
		});

		if (!res.ok) {
			const err = await res.json();
			console.error('Failed to get wallet address by household', err);
			throw new Error(err.error || 'failed to get wallet address');
		}

		// the response is WalletCreate type, but we only need the address
		const wallet: WalletUser = await res.json();
		console.log(`Fetched wallet address for household ${householdId}: ${wallet.wallet_address}`);
		return wallet.wallet_address;
	}

	async function getHouseholdByWalletAddress(walletAddress: string) {
		const res = await fetch(`${VITE_ADMIN_API_URL}/wallet/address/${walletAddress}`, {
			method: 'GET',
		});

		if (!res.ok) {
			throw new Error('failed to get household by wallet address');
		}

		const wallet: WalletUser = await res.json();
		return wallet.household_id;
	}

    async function linkHousehold(householdId: string) : Promise<WalletUser> {
        const signer = await getSigner();
		if (!WALLET_SIGNATURE_MESSAGE) throw new Error('VITE_WALLET_SIGNATURE_MESSAGE is not set');
        const message = WALLET_SIGNATURE_MESSAGE  + ` for household ${householdId}`;
        const signature = await signer.signMessage(message);
    	console.log('Signature received:', signature)
		console.log(`Message: ${message}`);

        const res = await fetch(`${VITE_ADMIN_API_URL}/wallet/connect`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
				householdId: householdId,
				address: address.value,
				signature: signature,
			} as WalletCreate),
        });

		console.log('Response status:', res.status);

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error || 'linking failed');
        }

        const wallet: WalletUser = await res.json();
		console.log(`Linked wallet ${wallet.wallet_address} to household ${wallet.household_id}`);
		return wallet;
    }

	async function unlinkHousehold(householdId: string) {
		const res = await fetch(`${VITE_ADMIN_API_URL}/wallet/disconnect/${householdId}`, {
			method: 'DELETE',
		});

		if (!res.ok) {
			const err = await res.json();
			throw new Error(err.error || 'unlinking failed');
		}

		return res.json();
	}

    return { linkHousehold, unlinkHousehold, getWalletAddressbyHousehold, getHouseholdByWalletAddress };
}