import { useWallet } from './useWallet';
type WalletCreate = {
	householdId: string;
	address: string;
	signature: string;
};
export function useHouseholdWalletLink() {
    const { address, getSigner } = useWallet();

    async function linkHousehold(householdId: string) {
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

        return res.json();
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

    return { linkHousehold, unlinkHousehold };
}