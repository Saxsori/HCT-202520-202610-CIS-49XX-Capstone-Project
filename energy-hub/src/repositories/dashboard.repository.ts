import { queryApi } from './influx.repository';
import { env } from '../config/env';



const bucket = env.influxDbBucket;
const TZ = env.timezone ?? 'UTC';
const WINDOW_DAYS = env.analysisWindowDays ?? 4;
// Number of hours to show in the hourly sparklines
const HOURS = 10;

// ---- Flux helpers ----------------------------------------------------------
const HEAD = `
import "date"
import "timezone"
option location = timezone.location(name: "${TZ}")
`;
const TODAY = '-24h';
const YDAY_START = `-48h`;
const YDAY_NOW = '-24h';

const run = async <T = any>(flux: string) => (await queryApi.collectRows(HEAD + flux)) as T[];
const num = async (flux: string) => Number((await run<{ _value: number }>(flux))[0]?._value ?? 0);

// Base query for energy settlements (kWh transferred) in a given time range
const settlements = (start: string, stop = 'now()') => `
	from(bucket: "${bucket}")
		|> range(start: ${start}, stop: ${stop})
		|> filter(fn: (r) => r._measurement == "energy_settlements" and r._field == "amount")`;



export interface DashboardPayload {
	generatedAt: string;
	context: {
		emissionFactorKgPerKwh: number; emissionFactorSource: string; emissionFactorYear: number | null;
		timezone: string; timestepMinutes: number; analysisWindowDays: number;
		dataFrom: string | null; dataTo: string | null; householdsWithData: number;
	};
	day: { transferKwh: number; txCount: number; txCountYesterdaySoFar: number; pendingCount: number; oldestPendingAt: string | null };
	hourly: { transferKwh: number[]; txCount: number[] };
	recent: { time: string; from: string; to: string; amount: number; txHash: string | null; status: string }[];
	topSellers: { householdId: string; kwh: number }[];
	topBuyers: { householdId: string; kwh: number }[];
	dataChecks: { p2pBoughtKwh: number; p2pSoldKwh: number; ssrPlusGridReliance: number };
}



// ---- Queries -----------------------------------------------------------------
// day's total energy transferred and number of settlements (transactions)
export const dayKwh = () => num(`${settlements(TODAY)} |> group() |> sum()`);
// day's total energy transferred and number of settlements (transactions)
export const dayTx = () => num(`${settlements(TODAY)} |> group() |> count()`);
// yesterday's total energy transferred and number of settlements (transactions) so far
export const ydayTx = () => num(`${settlements(YDAY_START, YDAY_NOW)} |> group() |> count()`);


// Hourly series for the sparklines (last HOURS buckets, gaps filled with 0)
export async function hourly(fn: 'sum' | 'count'): Promise<number[]> {
	const rows = await run<{ _value: number }>(`
		${settlements(`-${HOURS}h`)}
			|> group()
			|> aggregateWindow(every: 1h, fn: ${fn}, createEmpty: true)
			|> map(fn: (r) => ({ r with _value: if exists r._value then float(v: r._value) else 0.0 }))`);
	const v = rows.map(r => Number(r._value)).slice(-HOURS);
	return Array(Math.max(HOURS - v.length, 0)).fill(0).concat(v);
}
 

// Latest settlements today – needs txHash + status written with each settlement
export async function recent(limit = 8): Promise<DashboardPayload['recent']> {
	const rows = await run<any>(`
		from(bucket: "${bucket}")
			|> range(start: ${TODAY})
			|> filter(fn: (r) => r._measurement == "energy_settlements")
			|> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
			|> group()
			|> sort(columns: ["_time"], desc: true)
			|> limit(n: ${limit})`);
	return rows.map(r => ({
		time: r._time, from: r.from, to: r.to, amount: Number(r.amount ?? 0),
		txHash: r.txHash ?? null, status: r.status ?? 'pending',
	}));
}


// Who trades the most today (sellers by "from", buyers by "to")
export async function top(col: 'from' | 'to', n = 5) {
	const rows = await run<any>(`
		${settlements(TODAY)}
			|> group(columns: ["${col}"]) |> sum()
			|> group() |> sort(columns: ["_value"], desc: true) |> limit(n: ${n})
			|> keep(columns: ["${col}", "_value"])`);
	return rows.map(r => ({ householdId: r[col], kwh: Number(r._value) }));
}


// Settlements not confirmed yet (a growing number = energyhub / chain problem)
export async function pending() {
	const rows = await run<{ _time: string }>(`
		from(bucket: "${bucket}")
			|> range(start: ${TODAY})
			|> filter(fn: (r) => r._measurement == "energy_settlements" and r._field == "status" and r._value == "pending")
			|> group() |> sort(columns: ["_time"]) |> keep(columns: ["_time"])`);
	return { count: rows.length, oldest: rows[0]?._time ?? null };
}


// First / last timestamp of energy data in the analysis window
export async function dataSpan() {
	const q = (desc: boolean) => run<{ _time: string }>(`
		from(bucket: "${bucket}")
			|> range(start: -${WINDOW_DAYS}d)
			|> filter(fn: (r) => r._measurement == "energy")
			|> group() |> sort(columns: ["_time"], desc: ${desc}) |> limit(n: 1) |> keep(columns: ["_time"])`);
	const [a, b] = await Promise.all([q(false), q(true)]);
	return { from: a[0]?._time ?? null, to: b[0]?._time ?? null };
}


// Count of households with any energy data in the analysis window
export const householdsWithData = () => num(`
	from(bucket: "${bucket}")
		|> range(start: -${WINDOW_DAYS}d)
		|> filter(fn: (r) => r._measurement == "energy" and r._field == "consumption")
		|> group() |> distinct(column: "householdId") |> count()`);

