import { ref } from 'vue';

export type SummaryPeriod = 'today' | 'month';

export interface EnergyTotals {
	generated: number;
	consumed: number;
	exported: number;
	imported: number;
}

const HUB_API_URL = import.meta.env.VITE_ENERGYHUB_URL;
const HUB_API_TOKEN = import.meta.env.VITE_HUB_API_TOKEN;

const EMPTY: EnergyTotals = { generated: 0, consumed: 0, exported: 0, imported: 0 };

// Current window runs from the start of the period until now,
// the previous window covers the same elapsed time one period back so the trend compares like with like
function periodWindows(period: SummaryPeriod, now = new Date()) {
	const start = period === 'today'
		? new Date(now.getFullYear(), now.getMonth(), now.getDate())
		: new Date(now.getFullYear(), now.getMonth(), 1);
	const prevStart = period === 'today'
		? new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1)
		: new Date(start.getFullYear(), start.getMonth() - 1, 1);
	const prevStop = new Date(prevStart.getTime() + (now.getTime() - start.getTime()));
	return { current: { start, stop: now }, previous: { start: prevStart, stop: prevStop } };
}

async function fetchTotals(householdId: string, start: Date, stop: Date): Promise<EnergyTotals> {
	const params = new URLSearchParams({ start: start.toISOString(), stop: stop.toISOString() });
	const res = await fetch(
		`${HUB_API_URL}/energy/${encodeURIComponent(householdId)}/summary?${params}`,
		{ headers: { 'X-API-Token': HUB_API_TOKEN } },
	);
	if (!res.ok) throw new Error(`Summary request failed (${res.status})`);
	return res.json();
}

export function useEnergySummary() {
	const current = ref<EnergyTotals>({ ...EMPTY });
	const previous = ref<EnergyTotals>({ ...EMPTY });
	const window = ref<{ start: Date; stop: Date } | null>(null);
	const loading = ref(false);
	const error = ref<string | null>(null);

	async function fetchSummary(householdId: string, period: SummaryPeriod) {
		if (!householdId) return;
		loading.value = true;
		error.value = null;

		try {
			const windows = periodWindows(period);
			const [cur, prev] = await Promise.all([
				fetchTotals(householdId, windows.current.start, windows.current.stop),
				fetchTotals(householdId, windows.previous.start, windows.previous.stop),
			]);
			current.value = cur;
			previous.value = prev;
			window.value = windows.current;
		} catch (err) {
			console.error('Failed to fetch energy summary', err);
			error.value = 'Could not load energy summary';
		} finally {
			loading.value = false;
		}
	}

	return { current, previous, window, loading, error, fetchSummary };
}
