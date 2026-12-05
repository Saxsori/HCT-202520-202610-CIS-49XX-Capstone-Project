import { ref } from 'vue';

export type SettlementDirection = 'earned' | 'spent';

export interface SettlementTx {
	id: string;
	direction: SettlementDirection;
	counterparty: string;
	energyKwh: number;
	paymentAed: number;
	timestamp: Date;
}

interface ApiItem {
	time: string;
	seller: string;
	buyer: string;
	amountKwh: number;
	unitPrice: number;
	payment: number;
	txHash: string | null;
}

const HUB_URL = (import.meta.env.VITE_ENERGYHUB_URL ?? '').replace(/\/+$/, ''); // must end in /api/hub
const HUB_TOKEN = import.meta.env.VITE_HUB_API_TOKEN ?? '';

export function useSettlementHistory() {
	const transactions = ref<SettlementTx[]>([]);
	const loading = ref(false);
	const error = ref<string | null>(null);

	async function fetchHistory(householdId: string) {
		loading.value = true;
		error.value = null;
		try {
			if (!HUB_URL) throw new Error('VITE_HUB_URL is not set');
			if (!HUB_TOKEN) throw new Error('VITE_HUB_API_TOKEN is not set');

			const params = new URLSearchParams({
				start: new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString(), // required by the API
				household: householdId,
				page: '1',
				pageSize: '100',
			});

			const url = `${HUB_URL}/settlements?${params}`;
			const res = await fetch(url, { headers: { 'X-API-Token': HUB_TOKEN } });

			// read as text first: Caddy answers 401/404 with plain text, not JSON
			const text = await res.text();
			let body: any = null;
			try { body = JSON.parse(text); } catch { /* not JSON */ }

			if (!res.ok || body === null) {
				throw new Error(`HTTP ${res.status} from ${url}: ${body?.error ?? text.slice(0, 120)}`);
			}

			const items: ApiItem[] = body.transactions?.items ?? [];
			transactions.value = items.map((r, i) => {
				const earned = r.seller === householdId;
				return {
					id: r.txHash ? `${r.txHash}-${i}` : `${r.time}-${r.seller}-${r.buyer}-${i}`,
					direction: earned ? 'earned' : 'spent',
					counterparty: earned ? r.buyer : r.seller,
					energyKwh: r.amountKwh,
					paymentAed: r.payment,
					timestamp: new Date(r.time),
				};
			});
		} catch (e: any) {
			console.error('Failed to fetch settlement history:', e);
			error.value = 'Could not load transactions.';
			transactions.value = [];
		} finally {
			loading.value = false;
		}
	}

	return { transactions, loading, error, fetchHistory };
}