import { ref, watch, onMounted } from 'vue';
import { ethers } from 'ethers';
import { useWallet } from './useWallet';
import PaymentTokenAbi from '@/contracts/PaymentToken.json'
import deployment from '@/contracts/contract-address.json'
import { useHouseholdWalletLink } from './useHouseholdWalletLink';

const { getWalletAddressbyHousehold } = useHouseholdWalletLink();

const balance = ref<string>('0');
const loading = ref(false);
const error = ref<string | null>(null);
const RPC_URL = 'http://127.0.0.1:8545';

export function usePaymentTokenBalance() {
	loading.value = true;
	error.value = null;
    async function fetchBalanceByHousehold(householdId: string)  {
        const address = await getWalletAddressbyHousehold(householdId);
		console.log(`Fetched wallet address for household ${householdId}: ${address}`);
		
        try {
            const provider = new ethers.JsonRpcProvider(RPC_URL);
            const contract = new ethers.Contract(deployment.PaymentToken, PaymentTokenAbi.abi, provider);

            const [rawBalance, decimals] = await Promise.all([
                contract.balanceOf(address),
                contract.decimals(),
            ]);

            balance.value = ethers.formatUnits(rawBalance, decimals);
        } catch (err) {
            console.error('Failed to fetch PaymentToken balance', err);
            error.value = 'Could not fetch balance';
            balance.value = '0';
        } finally {
            loading.value = false;
        }
    }

    return { balance, loading, errorBalance : error , fetchBalanceByHousehold };
}