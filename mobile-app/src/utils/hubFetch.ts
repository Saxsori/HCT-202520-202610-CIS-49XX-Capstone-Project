const HUB_URL = (import.meta.env.VITE_ENERGYHUB_URL ?? '').replace(/\/+$/, ''); // must end in /api/hub
const HUB_TOKEN = import.meta.env.VITE_HUB_API_TOKEN;

export async function hubGet<T = any>(path: string, params?: Record<string, string>): Promise<T> {
	if (!HUB_URL) throw new Error('VITE_ENERGYHUB_URL is not set');
	const qs = params ? `?${new URLSearchParams(params)}` : '';
	const url = `${HUB_URL}${path}${qs}`;

	const res = await fetch(url, {
		headers: {
			Accept: 'application/json',
			...(HUB_TOKEN ? { 'X-API-Token': HUB_TOKEN } : {}),
		},
	});

	// read as text first: Caddy answers 401/404 with plain text, not JSON
	const text = await res.text();
	if (!res.ok) throw new Error(`Hub ${res.status} from ${url}: ${text.slice(0, 200)}`);
	try {
		return JSON.parse(text) as T;
	} catch {
		throw new Error(`Hub returned non-JSON from ${url}: ${text.slice(0, 120)}`);
	}
}

// Shape of one item in GET /settlements -> transactions.items
export interface SettlementItem {
	time: string;
	seller: string;
	buyer: string;
	amountKwh: number;
	unitPrice: number;
	payment: number;
	txHash: string | null;
}

export interface SettlementsPage {
	items: SettlementItem[];
	page: number;
	totalPages: number;
}

// GET /settlements returns an overview object; the rows live in transactions.items
export function extractPage(data: any): SettlementsPage {
	const t = data?.transactions;
	return {
		items: Array.isArray(t?.items) ? t.items : [],
		page: Number(t?.page ?? 1),
		totalPages: Number(t?.totalPages ?? 1),
	};
}