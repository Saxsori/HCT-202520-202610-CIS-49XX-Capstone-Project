import { ref, watch, onMounted } from 'vue';
import { ethers } from 'ethers';
import PaymentTokenAbi from '@/contracts/PaymentToken.json'
import EnergyTokenAbi from '@/contracts/EnergyToken.json'
import deployment from '@/contracts/contract-address.json'
import { useHouseholdWalletLink } from './useHouseholdWalletLink';

const { getWalletAddressbyHousehold } = useHouseholdWalletLink();

const pbalance = ref<string | null>(null);
const ebalance = ref<string | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);
const ETHEREUM_RPC_URL = import.meta.env.VITE_ETHEREUM_RPC_URL;

export function useTokensBalance() {
	loading.value = true;
	error.value = null;

    async function fetchPaymentTokenBalanceByHouseholdId(householdId: string)  {
        const address = await getWalletAddressbyHousehold(householdId);
		console.log(`Fetched wallet address for household ${householdId}: ${address}`);
		
        try {
            const provider = new ethers.JsonRpcProvider(ETHEREUM_RPC_URL);
            const contract = new ethers.Contract(deployment.PaymentToken, PaymentTokenAbi.abi, provider);

            const [rawBalance, decimals] = await Promise.all([
                contract.balanceOf(address),
                contract.decimals(),
            ]);

            pbalance.value = ethers.formatUnits(rawBalance, decimals);
			console.log(`Fetched PaymentToken balance for household ${householdId}: ${pbalance.value}`);
        } catch (err) {
            console.error('Failed to fetch PaymentToken balance', err);
            error.value = 'Could not fetch balance';
            pbalance.value = '0';
        } finally {
            loading.value = false;
        }
    }

	async function fetchEnergyTokenBalanceByHousholdId(householdId: string) {
		const address = await getWalletAddressbyHousehold(householdId);
		console.log(`Fetched wallet address for household ${householdId}: ${address}`);

		try {
			const provider = new ethers.JsonRpcProvider(ETHEREUM_RPC_URL);
			const contract = new ethers.Contract(deployment.EnergyToken, EnergyTokenAbi.abi, provider);

			const [rawBalance, decimals] = await Promise.all([
				contract.balanceOf(address),
				contract.decimals(),
			]);

			ebalance.value = ethers.formatUnits(rawBalance, decimals);
			console.log(`Fetched EnergyToken balance for household ${householdId}: ${ebalance.value}`);
		} catch (err) {
			console.error('Failed to fetch EnergyToken balance', err);
			error.value = 'Could not fetch balance';
			ebalance.value = '0';
		} finally {
			loading.value = false;
		}
	}


	async function refreshBalances(householdId: string) {
		if (!householdId) return;
		loading.value = true;
		error.value = null;
		try {
			await Promise.all([
				fetchPaymentTokenBalanceByHouseholdId(householdId),
				fetchEnergyTokenBalanceByHousholdId(householdId),
			]);
		} catch (e: any) {
			error.value = e?.message ?? 'Failed to load balances';
		} finally {
			loading.value = false;
		}
	}

	function resetBalances() {
		pbalance.value = null;
		ebalance.value = null;
	}

    return {pbalance, ebalance, refreshBalances, resetBalances, loading, errorBalance : error , fetchPaymentTokenBalanceByHouseholdId, fetchEnergyTokenBalanceByHousholdId };
}