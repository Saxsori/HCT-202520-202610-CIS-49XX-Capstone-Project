import { ref } from 'vue';
import { hubGet, extractPage, type SettlementItem } from '@/utils/hubFetch';

export interface TransferRow {
	id: string;
	type: 'Sent' | 'Received';
	counterparty: string;
	householdId: string | null;
	amount: number;
	payment: number;
	timestamp: number;
	label: string;
	txHash: string;
}

const PAGE_SIZE = 100;
const HISTORY_DAYS = 365;
const MAX_PAGES = 20;

export function useTransferHistory() {
	const transfers = ref<TransferRow[]>([]);
	const loading = ref(false);
	const error = ref<string | null>(null);

	async function loadTransfers(householdId: string) {
		if (!householdId) return;
		loading.value = true;
		error.value = null;

		try {
			const stop = new Date();
			const start = new Date(stop.getTime() - HISTORY_DAYS * 24 * 3600 * 1000);
			const all: SettlementItem[] = [];

			for (let page = 1; page <= MAX_PAGES; page++) {
				const data = await hubGet('/settlements', {
					start: start.toISOString(),
					stop: stop.toISOString(),
					household: householdId,
					page: String(page),
					pageSize: String(PAGE_SIZE),
				});
				const { items, totalPages } = extractPage(data);
				all.push(...items);
				if (page >= totalPages || items.length === 0) break;
			}

			transfers.value = all
				.map((r, i): TransferRow => {
					const sent = r.seller === householdId; // seller = energy shared = earned
					const other = String(sent ? r.buyer : r.seller);
					const ms = new Date(r.time).getTime();
					return {
						// index keeps keys unique: one batch tx can settle several matches
						id: `${r.txHash ?? r.time}-${r.seller}-${r.buyer}-${i}`,
						type: sent ? 'Sent' : 'Received',
						counterparty: other,
						householdId: other,
						amount: Number(r.amountKwh),
						payment: Number(r.payment),
						timestamp: ms,
						label: new Date(ms).toLocaleString('en-GB', {
							day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
						}),
						txHash: String(r.txHash ?? ''),
					};
				})
				.filter(t => !Number.isNaN(t.timestamp))
				.sort((a, b) => b.timestamp - a.timestamp);
		} catch (err: any) {
			console.error('Failed to load transfer history', err);
			error.value = 'Could not load transfer history';
			transfers.value = [];
		} finally {
			loading.value = false;
		}
	}

	return { transfers, loading, error, loadTransfers };
}