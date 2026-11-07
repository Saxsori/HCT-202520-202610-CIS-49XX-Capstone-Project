import { flux, fluxDateTime, fluxString } from '@influxdata/influxdb-client';
import { queryApi } from './influx.repository';
import { env } from '../config/env';
import { run, range } from './settlement.repository';


const bucket = env.influxDbBucket;

export interface HouseholdTotals {
	householdId: string;
	consumed: number;
	generated: number;
	lastSeen: string;
}

export async function queryHouseholdsOverview(start: Date, stop: Date): Promise<HouseholdTotals[]> {
	// energy in the window, one row per household
	const totalsQuery = flux`
		from(bucket: ${fluxString(bucket)})
			|> range(start: ${fluxDateTime(start.toISOString())}, stop: ${fluxDateTime(stop.toISOString())})
			|> filter(fn: (r) => r._measurement == "energy" and (r._field == "consumption" or r._field == "generation"))
			|> group(columns: ["householdId", "_field"])
			|> sum()
			|> group(columns: ["householdId"])
			|> pivot(rowKey: ["householdId"], columnKey: ["_field"], valueColumn: "_value")`;

	// last reading ever; also defines which households the hub knows about
	const lastSeenQuery = flux`
		from(bucket: ${fluxString(bucket)})
			|> range(start: 0)
			|> filter(fn: (r) => r._measurement == "energy" and r._field == "consumption")
			|> group(columns: ["householdId"])
			|> last()
			|> keep(columns: ["householdId", "_time"])`;

	const [totals, last] = await Promise.all([
		queryApi.collectRows<{ householdId: string; consumption?: number; generation?: number }>(totalsQuery),
		queryApi.collectRows<{ householdId: string; _time: string }>(lastSeenQuery),
	]);

	const byId = new Map(totals.map(t => [t.householdId, t]));
	return last.map(l => {
		const t = byId.get(l.householdId);
		return {
			householdId: l.householdId,
			consumed: Number(t?.consumption ?? 0),
			generated: Number(t?.generation ?? 0),
			lastSeen: l._time,
		};
	});
}

export function queryCommunitySeries(start: Date, stop: Date, every: string) {
	return run<{ _time: string; consumption?: number | null; generation?: number | null }>(`
		from(bucket: "${bucket}")
			${range(start, stop)}
			|> filter(fn: (r) => r._measurement == "energy" and (r._field == "consumption" or r._field == "generation"))
			|> group(columns: ["_field"])
			|> aggregateWindow(every: ${every}, fn: sum, createEmpty: true, timeSrc: "_start")
			|> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")`);
}