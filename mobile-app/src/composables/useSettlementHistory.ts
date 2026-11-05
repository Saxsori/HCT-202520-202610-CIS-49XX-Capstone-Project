import { ref } from 'vue';
import { ethers } from 'ethers';
import EnergySettlementAbi from '@/contracts/EnergySettlement.json';
import deployment from '@/contracts/contract-address.json';
import { useHouseholdWalletLink } from './useHouseholdWalletLink';

export type SettlementDirection = 'earned' | 'spent';

export interface SettlementTx {
	id: string;
	direction: SettlementDirection;
	counterparty: string;
	energyKwh: number;
	paymentAed: number;
	timestamp: Date;
	txHash: string;
}

const RPC_URL = import.meta.env.VITE_RPC_URL;
// Energy and payment tokens both use 18 decimals (1 energy token = 1 kWh, 1 payment token = 1 AED)
const TOKEN_DECIMALS = 18;

const transactions = ref<SettlementTx[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);

// The settlement history is fetched from the blockchain by querying the EnergySettlement contract for MatchSettled events.
export function useSettlementHistory() {
	const { getHouseholdByWalletAddress } = useHouseholdWalletLink();

	function shortAddress(address: string) {
		return `${address.slice(0, 6)}…${address.slice(-4)}`;
	}

	// Resolve each counterparty address to its household id once, fall back to a short address
	async function resolveCounterparties(addresses: string[]) {
		const unique = [...new Set(addresses)];
		const names = await Promise.all(
			unique.map(addr => getHouseholdByWalletAddress(addr).catch(() => shortAddress(addr)))
		);
		return new Map(unique.map((addr, i) => [addr, names[i]]));
	}

	// MatchSettled is only emitted when both energy and payment actually moved,
	// and its from/to are indexed so we can filter by our wallet on the node
	async function fetchHistory(walletAddress: string) {
		if (!walletAddress) return;
		loading.value = true;
		error.value = null;

		try {
			const provider = new ethers.JsonRpcProvider(RPC_URL);
			const contract = new ethers.Contract(deployment.EnergySettlement, EnergySettlementAbi.abi, provider);

			const [sold, bought] = await Promise.all([
				contract.queryFilter(contract.filters.MatchSettled(walletAddress, null)),
				contract.queryFilter(contract.filters.MatchSettled(null, walletAddress)),
			]);

			const logs = [
				...sold.map(log => ({ log, direction: 'earned' as const })),
				...bought.map(log => ({ log, direction: 'spent' as const })),
			].filter((entry): entry is { log: ethers.EventLog; direction: SettlementDirection } => entry.log instanceof ethers.EventLog);

			const blockNumbers = [...new Set(logs.map(({ log }) => log.blockNumber))];
			const blocks = await Promise.all(blockNumbers.map(n => provider.getBlock(n)));
			const blockTimes = new Map(blockNumbers.map((n, i) => [n, (blocks[i]?.timestamp ?? 0) * 1000]));

			const counterparties = await resolveCounterparties(
				logs.map(({ log, direction }) => direction === 'earned' ? log.args.to : log.args.from)
			);

			transactions.value = logs
				.map(({ log, direction }) => {
					const other = direction === 'earned' ? log.args.to : log.args.from;
					return {
						id: `${log.transactionHash}-${log.index}`,
						direction,
						counterparty: counterparties.get(other) ?? shortAddress(other),
						energyKwh: Number(ethers.formatUnits(log.args.amount, TOKEN_DECIMALS)),
						// The ABI calls this arg `price`, but the contract emits the total payment (amount * price)
						paymentAed: Number(ethers.formatUnits(log.args.price, TOKEN_DECIMALS)),
						timestamp: new Date(blockTimes.get(log.blockNumber) ?? 0),
						txHash: log.transactionHash,
					};
				})
				.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
		} catch (err) {
			console.error('Failed to fetch settlement history', err);
			error.value = 'Could not load transactions';
		} finally {
			loading.value = false;
		}
	}

	return { transactions, loading, error, fetchHistory };
}
