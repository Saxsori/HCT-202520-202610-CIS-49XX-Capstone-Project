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
export function useHouseholdWalletLink() {
    const { address, getSigner } = useWallet();

	async function getWalletAddressbyHousehold(householdId: string) {
		const res = await fetch(`http://localhost:8000/wallet/${householdId}`, {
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

    async function linkHousehold(householdId: string) : Promise<WalletUser> {
        const signer = await getSigner();
        const message = `Link wallet to household ${householdId}`;
        const signature = await signer.signMessage(message);
    	console.log('Signature received:', signature)

        const res = await fetch('http://localhost:8000/wallet/connect', {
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
		const res = await fetch(`http://localhost:8000/wallet/disconnect/${householdId}`, {
			method: 'DELETE',
		});

		if (!res.ok) {
			const err = await res.json();
			throw new Error(err.error || 'unlinking failed');
		}

		return res.json();
	}

    return { linkHousehold, unlinkHousehold, getWalletAddressbyHousehold };
}