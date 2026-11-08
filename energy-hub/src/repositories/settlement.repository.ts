import { queryApi } from './influx.repository';
import { env } from '../config/env';


const bucket = env.influxDbBucket;
const TZ = env.timezone ?? 'UTC';
const HOUSEHOLD_ID_RE = /^[A-Za-z0-9_-]+$/;

// so daily / monthly buckets line up with local midnight instead of UTC
const HEAD = `
import "timezone"
option location = timezone.location(name: "${TZ}")
`;

export type Role = 'any' | 'seller' | 'buyer';

export interface SettlementTotals { count: number; amount: number; payment: number; maxAmount: number }

export const run = <T = any>(q: string) => queryApi.collectRows<T>(HEAD + q);
export const range = (start: Date, stop: Date) => `|> range(start: ${start.toISOString()}, stop: ${stop.toISOString()})`;

// household ids end up inside Flux, so they are validated here as well as in the controller
function assertHousehold(id?: string) {
	if (id !== undefined && !HOUSEHOLD_ID_RE.test(id)) throw new Error('invalid householdId');
}

const settlementPred = (hh?: string, role: Role = 'any') => {
	if (!hh) return '';
	if (role === 'seller') return ` and r.from == "${hh}"`;
	if (role === 'buyer') return ` and r.to == "${hh}"`;
	return ` and (r.from == "${hh}" or r.to == "${hh}")`;
};
const gridPred = (hh?: string) => (hh ? ` and r.householdId == "${hh}"` : '');


// count / kWh / payment / biggest trade in the window (optionally for one household, as seller, buyer or either)
export async function querySettlementTotals(start: Date, stop: Date, household?: string, role: Role = 'any'): Promise<SettlementTotals> {
	assertHousehold(household);
	const [row] = await run<SettlementTotals>(`
		from(bucket: "${bucket}")
			${range(start, stop)}
			|> filter(fn: (r) => r._measurement == "energy_settlements" and (r._field == "amount" or r._field == "payment")${settlementPred(household, role)})
			|> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
			|> group()
			|> map(fn: (r) => ({
				amount: if exists r.amount then r.amount else 0.0,
				payment: if exists r.payment then r.payment else 0.0
			}))
			|> reduce(
				identity: { count: 0, amount: 0.0, payment: 0.0, maxAmount: 0.0 },
				fn: (r, accumulator) => ({
					count: accumulator.count + 1,
					amount: accumulator.amount + r.amount,
					payment: accumulator.payment + r.payment,
					maxAmount: if r.amount > accumulator.maxAmount then r.amount else accumulator.maxAmount
				})
			)`);
	return {
		count: Number(row?.count ?? 0),
		amount: Number(row?.amount ?? 0),
		payment: Number(row?.payment ?? 0),
		maxAmount: Number(row?.maxAmount ?? 0),
	};
}


// one page of transactions, newest first
export function querySettlementPage(start: Date, stop: Date, limit: number, offset: number, household?: string) {
	assertHousehold(household);
	// pivot BEFORE group(): amount is a double and tx is a string, so they can't share one table yet
	return run(`
		from(bucket: "${bucket}")
			${range(start, stop)}
			|> filter(fn: (r) => r._measurement == "energy_settlements"${settlementPred(household)})
			|> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
			|> group()
			|> sort(columns: ["_time", "from", "to"], desc: true)
			|> limit(n: ${limit}, offset: ${offset})`);
}


// kWh traded per bucket. Without a household: one column "all". With one: "sold" and "bought".
export function querySettlementSeries(start: Date, stop: Date, every: string, household?: string) {
	assertHousehold(household);
	const role = household ? `if r.from == "${household}" then "sold" else "bought"` : `"all"`;
	return run<{ _time: string; all?: number | null; sold?: number | null; bought?: number | null }>(`
		from(bucket: "${bucket}")
			${range(start, stop)}
			|> filter(fn: (r) => r._measurement == "energy_settlements" and r._field == "amount"${settlementPred(household)})
			|> map(fn: (r) => ({ r with role: ${role} }))
			|> group(columns: ["role"])
			|> aggregateWindow(every: ${every}, fn: sum, createEmpty: true, timeSrc: "_start")
			|> pivot(rowKey: ["_time"], columnKey: ["role"], valueColumn: "_value")`);
}


// import / export / curtail per bucket (the energy that was NOT traded P2P)
export function queryGridSeries(start: Date, stop: Date, every: string, household?: string) {
	assertHousehold(household);
	return run<{ _time: string; import?: number | null; export?: number | null; curtail?: number | null }>(`
		from(bucket: "${bucket}")
			${range(start, stop)}
			|> filter(fn: (r) => r._measurement == "grid_residual"${gridPred(household)})
			|> group(columns: ["_field"])
			|> aggregateWindow(every: ${every}, fn: sum, createEmpty: true, timeSrc: "_start")
			|> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")`);
}


export async function queryGridTotals(start: Date, stop: Date, household?: string) {
	assertHousehold(household);
	const rows = await run<{ _field: string; _value: number }>(`
		from(bucket: "${bucket}")
			${range(start, stop)}
			|> filter(fn: (r) => r._measurement == "grid_residual"${gridPred(household)})
			|> group(columns: ["_field"])
			|> sum()`);
	const v = (f: string) => Number(rows.find(r => r._field === f)?._value ?? 0);
	return { import: v('import'), export: v('export'), curtail: v('curtail') };
}


export async function queryTopTraders(start: Date, stop: Date, col: 'from' | 'to', n = 5) {
	const rows = await run<Record<string, any>>(`
		from(bucket: "${bucket}")
			${range(start, stop)}
			|> filter(fn: (r) => r._measurement == "energy_settlements" and r._field == "amount")
			|> group(columns: ["${col}"])
			|> sum()
			|> group()
			|> sort(columns: ["_value"], desc: true)
			|> limit(n: ${n})
			|> keep(columns: ["${col}", "_value"])`);
	return rows.map(r => ({ householdId: String(r[col]), kwh: Number(r._value) }));
}