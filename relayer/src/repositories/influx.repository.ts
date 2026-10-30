import { InfluxDB, Point } from '@influxdata/influxdb-client';
import { env } from '../config/env';


const url = env.influxDbUrl;
const token = env.influxDbToken;
const org = env.influxDbOrg;
const bucket = env.influxDbBucket;
const influxDB = new InfluxDB({ url, token });

export const writeApi = influxDB.getWriteApi(org, bucket);
export const queryApi = influxDB.getQueryApi(org);

const HOUSEHOLD_ID_RE = /^[A-Za-z0-9_-]+$/;
const RANGE_RE = /^-\d+[smhdw]$/;

const EXPORT_CAP_KWH = Number(process.env.EXPORT_CAP_KWH ?? 1.0);


export async function writeConsumption(householdId: string, consumption: number, ts: Date, generation?: number) {
	// Create a new InfluxDB point
	// point means a single data record in InfluxDB, representing a measurement with associated tags and fields
	// In this case, we create a point for the "energy" measurement, with tags for householdId and fields for consumption and generation
	// We also optionally set the timestamp if provided, otherwise it will default to the server's current time when written to InfluxDB
	// This structure allows us to efficiently store and query energy data for different households over time

	const point = new Point('energy')
		.tag('householdId', householdId)
		.floatField('consumption', consumption)
		.timestamp(ts);

	if (generation !== undefined) point.floatField('generation', generation);
	console.log('Writing consumption point:', point.toLineProtocol());

	// Write the point to InfluxDB
	// The writeApi.writePoint() method queues the point for writing, and writeApi.flush() ensures that all queued points are sent to InfluxDB immediately
	// This is important for real-time data processing, as it minimizes the delay between receiving the data and it being available in InfluxDB for querying
	writeApi.writePoint(point);
	await writeApi.flush();
}


export async function writeGeneration(householdId: string, generation: number, ts: Date) {
	const point = new Point('energy')
		.tag('householdId', householdId)
		.floatField('generation', generation)
		.timestamp(ts);

	console.log('Writing generation point:', point.toLineProtocol());

	writeApi.writePoint(point);
	await writeApi.flush();
}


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

	console.log('Writing claim event point:', p.toLineProtocol());

	writeApi.writePoint(p);
	await writeApi.flush();
}


export async function writeEnergySettlement(from: string, to: string, amount: number, price: number, timestamp: Date) {
	const p = new Point('energy_settlements')
		.tag('from', from)
		.tag('to', to)
		.floatField('amount', amount)
		.floatField('price', price)
		.timestamp(timestamp);

	console.log('Writing energy settlement point:', p.toLineProtocol());

	writeApi.writePoint(p);
	await writeApi.flush();
}


export function queryHouseholdEnergy(householdId: string, from: string) {
	if (!HOUSEHOLD_ID_RE.test(householdId)) throw new Error('invalid householdId');
	if (!RANGE_RE.test(from)) throw new Error('invalid range');
	// Construct a Flux query to retrieve energy data for the specified household and time range
	// The query filters the data from the specified bucket, selects the "energy" measurement, and filters by householdId
	// It also pivots the data to have a more convenient format for the client, with timestamps as rows and fields as columns
	// The 'from' parameter allows clients to specify a custom time range for their queries, such as '-1h' for the last hour or '-7d' for the last week
	// range(start: ${from}) means that we want to retrieve data starting from the specified time relative to now (e.g., '-1h' means 1 hour ago)
	// filter(fn: (r) => r._measurement == "energy") ensures that we only get data from the "energy" measurement, which is where we store our energy data
	// filter(fn: (r) => r.householdId == "${householdId}") ensures that we only get data for the specified householdId, which is a tag in our InfluxDB schema
	// pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value") transforms the data from a long format (where each field is a separate row) to a wide format (where each field is a separate column), making it easier for clients to consume
	// pivot means that we want to rearrange the data so that each unique timestamp becomes a row, and the different fields (consumption and generation) become columns with their corresponding values

	const flux = `
		from(bucket: "${bucket}")
		|> range(start: ${from})
		|> filter(fn: (r) => r._measurement == "energy")
		|> filter(fn: (r) => r.householdId == "${householdId}")
		|> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
	`;
	// Execute the query and collect results
	// The queryApi.collectRows() method executes the Flux query and collects the results into an array of objects, where each object represents a row of data with the timestamp and field values
	// This allows us to easily return the data to the client in a structured format, such as JSON
	// The results will include the timestamp (as _time) and the corresponding consumption and generation values for each record that matches the query criteria
	return queryApi.collectRows(flux);
}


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


export function writeResidual(
	householdId: string,
	r: { import: number; export: number; curtail: number },
	ts: Date = new Date()
) {
	const p = new Point('grid_residual')
		.tag('householdId', householdId)
		.floatField('import', r.import)
		.floatField('export', r.export)
		.floatField('curtail', r.curtail)
		.timestamp(ts);

	console.log('Writing grid residual point:', p.toLineProtocol());
	writeApi.writePoint(p); // no flush here, we flush once per cycle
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
	await writeApi.flush();
}


export const flushInflux = () => writeApi.flush();


export async function pingInflux() {
	await queryApi.collectRows('buckets()');
}


export const isInfluxConnected = async () => {
	try { await pingInflux(); return true; } catch { return false; }
};
