import { queryApi } from './influx.repository';
import { env } from '../config/env';

const bucket = env.influxDbBucket;

export interface HouseholdTotals {
	householdId: string;
	consumed: number;
	generated: number;
	lastSeen: string | null;
}

// `from` must be validated against RANGE_RE by the caller (it is interpolated into Flux)
export async function queryHouseholdsOverview(from: string): Promise<HouseholdTotals[]> {
	const totalsQ = `
		from(bucket: "${bucket}")
			|> range(start: ${from})
			|> filter(fn: (r) => r._measurement == "energy" and (r._field == "consumption" or r._field == "generation"))
			|> group(columns: ["householdId", "_field"])
			|> sum()
			|> group(columns: ["householdId"])
			|> pivot(rowKey: ["householdId"], columnKey: ["_field"], valueColumn: "_value")`;

	const lastQ = `
		from(bucket: "${bucket}")
			|> range(start: ${from})
			|> filter(fn: (r) => r._measurement == "energy" and r._field == "consumption")
			|> group(columns: ["householdId"])
			|> last()
			|> keep(columns: ["householdId", "_time"])`;

	const [totals, last] = await Promise.all([
		queryApi.collectRows<{ householdId: string; consumption?: number; generation?: number }>(totalsQ),
		queryApi.collectRows<{ householdId: string; _time: string }>(lastQ),
	]);

	const lastSeen = new Map(last.map((r : any) => [r.householdId, r._time]));
	return totals.map((r : any ) => ({
		householdId: r.householdId,
		consumed: Number(r.consumption ?? 0),
		generated: Number(r.generation ?? 0),
		lastSeen: lastSeen.get(r.householdId) ?? null,
	}));
}
