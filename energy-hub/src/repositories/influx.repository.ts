import { InfluxDB, Point,  flux, fluxDateTime, fluxString } from '@influxdata/influxdb-client';
import { env } from '../config/env';
import { EXPORT_CAP_KWH } from '../config/timing';
import { EnergyTotals } from '../types/energy.types';

const url = env.influxDbUrl;
const token = env.influxDbToken;
const org = env.influxDbOrg;
const bucket = env.influxDbBucket;
const influxDB = new InfluxDB({ url, token });

export const writeApi = influxDB.getWriteApi(org, bucket);
export const queryApi = influxDB.getQueryApi(org);
export const flushInflux = () => writeApi.flush();

const HOUSEHOLD_ID_RE = /^[A-Za-z0-9_-]+$/;
const RANGE_RE = /^-\d+[smhdw]$/;


/**
 Notes about InfluxDB points and writing data:
 * Write a new InfluxDB point
 * point means a single data record in InfluxDB, representing a measurement with associated tags and fields
 * In this case, we create a point for the "energy" measurement, with tags for householdId and fields for consumption and generation
 * We also optionally set the timestamp if provided, otherwise it will default to the server's current time when written to InfluxDB
 * This structure allows us to efficiently store and query energy data for different households over time
 * Write the point to InfluxDB
 * The writeApi.writePoint() method queues the point for writing, and writeApi.flush() ensures that all queued points are sent to InfluxDB immediately
 * This is important for real-time data processing, as it minimizes the delay between receiving the data and it being available in InfluxDB for querying
**/

/**
 Notes about querying InfluxDB data:
 * Construct a Flux query to retrieve energy data for the specified household and time range
 * The query filters the data from the specified bucket, selects the "energy" measurement, and filters by householdId
 * It also pivots the data to have a more convenient format for the client, with timestamps as rows and fields as columns
 * The 'from' parameter allows clients to specify a custom time range for their queries, such as '-1h' for the last hour or '-7d' for the last week
 * range(start: ${from}) means that we want to retrieve data starting from the specified time relative to now (e.g., '-1h' means 1 hour ago)
 * filter(fn: (r) => r._measurement == "energy") ensures that we only get data from the "energy" measurement, which is where we store our energy data
 * filter(fn: (r) => r.householdId == "${householdId}") ensures that we only get data for the specified householdId, which is a tag in our InfluxDB schema
 * pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value") transforms the data from a long format (where each field is a separate row) to a wide format (where each field is a separate column), making it easier for clients to consume
 * pivot means that we want to rearrange the data so that each unique timestamp becomes a row, and the different fields (consumption and generation) become columns with their corresponding values
 Execute the query and collect results
 * The queryApi.collectRows() method executes the Flux query and collects the results into an array of objects, where each object represents a row of data with the timestamp and field values
 * This allows us to easily return the data to the client in a structured format, such as JSON
 * The results will include the timestamp (as _time) and the corresponding consumption and generation values for each record that matches the query criteria
**/

export async function writeConsumption(householdId: string, consumption: number, ts: Date, generation?: number) {
	const point = new Point('energy')
		.tag('householdId', householdId)
		.floatField('consumption', consumption)
		.timestamp(ts);

	if (generation !== undefined) point.floatField('generation', generation);
	console.log('[EnergyHub] Writing consumption point:', point.toLineProtocol());

	writeApi.writePoint(point);
	await writeApi.flush();
}


// every match the engine produced, with its outcome (status: settled | failed | dropped)
export function writeMatch(from: string, to: string, amountKwh: number, status: string, ts: Date, reason?: string) {
	const p = new Point('matches')
		.tag('from', from)
		.tag('to', to)
		.tag('status', status)
		.floatField('amount', amountKwh)
		.timestamp(ts);

	if (reason) p.stringField('reason', reason);
	console.log('[EnergyHub] Writing match point:', p.toLineProtocol());

	writeApi.writePoint(p);
}

// This function writes an unattested residual to InfluxDB based on the generation and consumption values for a household.
export async function writeClaimEvent(
	householdId: string,
	ts: Date,
	status: string,
	claimId: string,
	generationClaimed: number,
	reason?: string
) {
	const p = new Point('claim_events')
		.tag('householdId', householdId)
		.tag('status', status)
		.stringField('claimId', claimId)
		.floatField('generation_claimed', generationClaimed)
		.timestamp(ts);

	if (reason) p.stringField('reason', reason);
	console.log('[EnergyHub] Writing claim event point:', p.toLineProtocol());

	writeApi.writePoint(p);
	await writeApi.flush();
}


// only settled matches. ts = step boundary (the same _time as energy and grid_residual)
export function writeEnergySettlement(
	s: { from: string; to: string; amountKwh: number; unitPrice: number; payment: number; ts: Date; txHash: string }
) {
	console.log('[EnergyHub] Writing energy settlement point:', s);
	writeApi.writePoint(new Point('energy_settlements')
		.tag('from', s.from).tag('to', s.to)
		.floatField('amount', s.amountKwh)
		.floatField('price', s.unitPrice)
		.floatField('payment', s.payment)
		.stringField('tx', s.txHash)
		.timestamp(s.ts));
}


export function queryHouseholdEnergy(householdId: string, from: string) {
	if (!HOUSEHOLD_ID_RE.test(householdId)) throw new Error('invalid householdId');
	if (!RANGE_RE.test(from)) throw new Error('invalid range');

	const flux = `
		from(bucket: "${bucket}")
		|> range(start: ${from})
		|> filter(fn: (r) => r._measurement == "energy")
		|> filter(fn: (r) => r.householdId == "${householdId}")
		|> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
	`;
	return queryApi.collectRows(flux);
}


// get claim events for a household, optionally filtered by status (settled, failed, dropped) and time range
export function queryClaimEvents(householdId: string, from: string, status?: string) {
	if (!HOUSEHOLD_ID_RE.test(householdId)) throw new Error('invalid householdId');
	if (!RANGE_RE.test(from)) throw new Error('invalid range');
	if (status && !/^[a-z]+$/.test(status)) throw new Error('invalid status');
 
	const statusFilter = status ? `|> filter(fn: (r) => r.status == "${status}")` : '';
	const flux = `
		from(bucket: "${bucket}")
		|> range(start: ${from})
		|> filter(fn: (r) => r._measurement == "claim_events")
		|> filter(fn: (r) => r.householdId == "${householdId}")
		${statusFilter}
		|> pivot(rowKey: ["_time", "status"], columnKey: ["_field"], valueColumn: "_value")
	`;
	return queryApi.collectRows(flux);
}


// one row per household-step: where the energy that was NOT traded P2P went
export function writeResidual(
	householdId: string,
	r: { import: number; export: number; curtail: number },
	ts: Date = new Date()
) {
	console.log(`[EnergyHub] Writing residual point: ${householdId} - ${ts.toISOString()} - ${JSON.stringify(r)}`);
	writeApi.writePoint(new Point('grid_residual')
		.tag('householdId', householdId)
		.floatField('import', r.import)
		.floatField('export', r.export)
		.floatField('curtail', r.curtail)
		.timestamp(ts));
}


// This function writes an unattested residual to InfluxDB based on the generation and consumption values for a household.
// It calculates the net energy (generation - consumption) and determines how much can be exported to the grid based on a predefined export cap.
// If the net energy is positive, it writes the export and curtail values accordingly. If the net energy is negative, it writes the import value.
// This function ensures that even if a production claim fails, we still record the residual energy data for analysis and reporting purposes. 
export async function writeUnattestedResidual(householdId: string, generation: number, consumption: number, ts: Date) {
	const net = generation - consumption;
	if (net >= 0) {
		const exp = Math.min(net, EXPORT_CAP_KWH);
		writeResidual(householdId, { import: 0, export: exp, curtail: net - exp }, ts);
	} else {
		writeResidual(householdId, { import: -net, export: 0, curtail: 0 }, ts);
	}

	console.log('[EnergyHub] Writing unattested residual point:', { householdId, generation, consumption, ts });
	await writeApi.flush();
}


export async function pingInflux() {
	await queryApi.collectRows('buckets()');
}

export const isInfluxConnected = async () => {
	try { await pingInflux(); return true; } catch { return false; }
};


// This function queries InfluxDB to calculate the total energy generated, consumed, exported, and imported for a specific household within a given time range.
export async function queryHouseholdTotals(householdId: string, start: Date, stop: Date): Promise<EnergyTotals> {
	// Sum every reading in [start, stop) into one row
	// Consumption and generation are written as separate points with the same timestamp, so pivot joins them back into one row per reading
	// A reading only has the fields that were written for it, so missing ones default to 0
	// Per reading: surplus (generation > consumption) counts as exported, deficit counts as imported from the grid
	const query = flux`
		from(bucket: ${fluxString(bucket)})
			|> range(start: ${fluxDateTime(start.toISOString())}, stop: ${fluxDateTime(stop.toISOString())})
			|> filter(fn: (r) => r._measurement == "energy" and r.householdId == ${fluxString(householdId)})
			|> filter(fn: (r) => r._field == "consumption" or r._field == "generation")
			|> group(columns: ["householdId"])
			|> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
			|> map(fn: (r) => ({
				gen: if exists r.generation then r.generation else 0.0,
				cons: if exists r.consumption then r.consumption else 0.0
			}))
			|> group()
			|> reduce(
				identity: { generated: 0.0, consumed: 0.0, exported: 0.0, imported: 0.0 },
				fn: (r, accumulator) => ({
					generated: accumulator.generated + r.gen,
					consumed: accumulator.consumed + r.cons,
					exported: accumulator.exported + (if r.gen > r.cons then r.gen - r.cons else 0.0),
					imported: accumulator.imported + (if r.cons > r.gen then r.cons - r.gen else 0.0)
				})
			)
	`;
	const [row] = await queryApi.collectRows<EnergyTotals>(query);
	return {
		generated: row?.generated ?? 0,
		consumed: row?.consumed ?? 0,
		exported: row?.exported ?? 0,
		imported: row?.imported ?? 0,
	};
}