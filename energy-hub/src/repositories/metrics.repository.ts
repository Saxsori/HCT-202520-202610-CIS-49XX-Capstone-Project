import { queryApi } from './influx.repository';
import { env } from '../config/env';


const bucket = env.influxDbBucket;
const CO2_EMISSION_FACTOR = 0.5; // kg CO₂ per kWh consumed, this is a placeholder value and should be replaced with the actual emission factor based on the energy mix of the grid
// range is all days
const rangeStart = `-7d`;

type selfConsumptionResult = {
	householdId: string;
	selfConsumption: number;
};

type p2pBuyResult = {
	householdId: string;
	p2pBought: number;
};

type p2pSellResult = {
	householdId: string;
	p2pSold: number;
};

type gridBuyResult = {
	householdId: string;
	gridBuy: number;
};

type totalConsumptionAndGenerationResult = {
	consumption: number;
	generation: number;
};

type co2PerHouseholdResult = {
	householdId: string;
	co2PerHousehold: number;
};

type renewableFractionOfLoadResult = {
	householdId: string;
	renewableFractionOfLoad: number;
};


// Claim 1 — "Enable entities to be independent producers of their energy"
// self consumption = consumption - generation
export async function querySelfConsumption() : Promise<selfConsumptionResult[]> {
	// Query the self-consumption metrics for a specific household
	// This function would typically use the queryApi to fetch data from InfluxDB
	// and then calculate the self-consumption based on the retrieved data
	// ensure both consumption and generation are present for the household, otherwise self-consumption is 0
	const fluxQuery = `
		from(bucket: "${bucket}")
			|> range(start: ${rangeStart})
			|> filter(fn: (r) => r._measurement == "energy")
			|> filter(fn: (r) => r._field == "consumption" or r._field == "generation")
			|> group(columns: ["householdId"])
			|> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
			|> filter(fn: (r) => exists r.generation and exists r.consumption)
			|> map(fn: (r) => ({ r with self: if r.generation < r.consumption then r.generation else r.consumption }))
			|> sum(column: "self")
			|> keep(columns: ["householdId", "self"])
			|> rename(columns: {self: "selfConsumption"})
	`;

	const result = await queryApi.collectRows(fluxQuery);
	return result as selfConsumptionResult[];
}


// p2p energy bought = sum of all energy bought from other households (p2p) in the last 24h
export async function queryP2PBuy() : Promise<p2pBuyResult[]> {
	// the p2p bought is not directly stored, but can be inferred from the energy settlement events where the household is the buyer
	// so energy bought for all households in the last 24h can be computed by summing the 'amount' field from the energy settlement events where the household is the buyer
	const fluxQuery = `
		from(bucket: "${bucket}")
			|> range(start: ${rangeStart})
			|> filter(fn: (r) => r._measurement == "energy_settlements" and r._field == "amount")
			|> group(columns: ["to"])
			|> sum(column: "_value")
			|> keep(columns: ["to", "_value"])
			|> rename(columns: {"to": "householdId", "_value": "p2pBought"})
	`;

	const result = await queryApi.collectRows(fluxQuery);
	return result as p2pBuyResult[];
}


// p2p energy sold = sum of all energy sold to other households (p2p) in the last 24h
export async function queryP2PSell() : Promise<p2pSellResult[]>	 {
	// the p2p sold is not directly stored, but can be inferred from the energy settlement events where the household is the seller
	// so energy sold for all households in the last 24h can be computed by summing the 'amount' field from the energy settlement events where the household is the seller
	const fluxQuery = `
		from(bucket: "${bucket}")
			|> range(start: ${rangeStart})
			|> filter(fn: (r) => r._measurement == "energy_settlements" and r._field == "amount")
			|> group(columns: ["from"])
			|> sum(column: "_value")
			|> keep(columns: ["from", "_value"])
			|> rename(columns: {"from": "householdId", "_value": "p2pSold"})
	`;

	const result = await queryApi.collectRows(fluxQuery);
	return result as p2pSellResult[];
}


// total energy bought = sum of all energy bought from the grid in the last 24h
export async function queryGridBuy() : Promise<gridBuyResult[]> {
	// the grid bought is not directly stored, but can be inferred from the energy settlement events where the household is the buyer and the seller is the grid (e.g., a special address)
	// so energy bought from the grid for all households in the last 24h can be computed by summing the 'amount' field from the energy settlement events where the household is the buyer and the seller is the grid
	const fluxQuery = `
		from(bucket: "${bucket}")
			|> range(start: ${rangeStart})
			|> filter(fn: (r) => r._measurement == "grid_residual" and r._field == "import")
			|> group(columns: ["householdId"])
			|> sum(column: "_value")
			|> keep(columns: ["householdId", "_value"])
			|> rename(columns: {"_value": "gridBuy"})
	`;

	const result = await queryApi.collectRows(fluxQuery);
	return result as gridBuyResult[];
}


export async function queryTotalConsumptionAndGeneration() : Promise<totalConsumptionAndGenerationResult> {
	// Query the total consumption and generation metrics for all households in the last 24h
	const fluxQuery = `
		from(bucket: "${bucket}")
			|> range(start: ${rangeStart})
			|> filter(fn: (r) => r._measurement == "energy")
			|> filter(fn: (r) => r._field == "consumption" or r._field == "generation")
			|> group(columns: ["_field"])
			|> sum(column: "_value")
			|> keep(columns: ["_field", "_value"])
	`;
	const rows = (await queryApi.collectRows(fluxQuery)) as { _field: string; _value: number }[];
	const out: totalConsumptionAndGenerationResult = { consumption: 0, generation: 0 };
	for (const r of rows) {
		if (r._field === 'consumption') out.consumption = Number(r._value);
		if (r._field === 'generation') out.generation = Number(r._value);
	}
	return out;
}


// Self-consumption rate (SCR) = self_consumed / total_gen
export async function querySelfConsumptionRate(): Promise<number> {
	const total = await queryTotalConsumptionAndGeneration();
	const self = (await querySelfConsumption()).reduce((a, r) => a + (r.selfConsumption ?? 0), 0);
	return total.generation > 0 ? self / total.generation : 0;
}

// Self-sufficiency rate (SSR) = (self_consumed + p2p_bought) / total_load
export async function querySelfSufficiencyRate(): Promise<number> {
	const total = await queryTotalConsumptionAndGeneration();
	const self = (await querySelfConsumption()).reduce((a, r) => a + (r.selfConsumption ?? 0), 0);
	const bought = (await queryP2PBuy()).reduce((a, r) => a + (r.p2pBought ?? 0), 0);
	return total.consumption > 0 ? (self + bought) / total.consumption : 0;
}

// Grid reliance = grid_import / total_load
export async function queryGridReliance(): Promise<number> {
	const total = await queryTotalConsumptionAndGeneration();
	const imp = (await queryGridBuy()).reduce((a, r) => a + (r.gridBuy ?? 0), 0);
	return total.consumption > 0 ? imp / total.consumption : 0;
}


// P2P trade volume = Σ p2p_sold_kWh
export async function queryP2PTradeVolume(): Promise<number> {
	return (await queryP2PSell()).reduce((a, r) => a + (r.p2pSold ?? 0), 0);
}

async function scalar(flux: string): Promise<number> {
	const rows = (await queryApi.collectRows(flux)) as { _value: number }[];
	return Number(rows[0]?._value ?? 0);
}

// # timesteps where grid_import = 0
export async function queryAutarkyHours() : Promise<number> {
	return scalar(`
		from(bucket: "${bucket}")
			|> range(start: ${rangeStart})
			|> filter(fn: (r) => r._measurement == "grid_residual" and r._field == "import")
			|> filter(fn: (r) => r._value == 0.0)
			|> group()
			|> count()
	`);
}


export async function queryP2PParticipation() : Promise<number> {
	return scalar(`
		from(bucket: "${bucket}")
			|> range(start: ${rangeStart})
			|> filter(fn: (r) => r._measurement == "energy_settlements" and r._field == "amount" and r._value > 0.0)
			|> group()
			|> distinct(column: "from")
			|> count()
	`);
}


// Claim 2 — "Support reducing curtailment cases"
// Curtailment events frequency = number of curtailment events in the last 24h
export async function queryCurtailmentEvents() : Promise<number> {
	return scalar(`
		from(bucket: "${bucket}")
			|> range(start: ${rangeStart})
			|> filter(fn: (r) => r._measurement == "grid_residual" and r._field == "curtail" and r._value > 0.0)
			|> group()
			|> count()
	`);
}


// Curtailment Rate = total curtailment / total generation
export async function queryCurtailmentRate(): Promise<number> {
	const total = await queryTotalConsumptionAndGeneration();
	const curt = await queryTotalCurtailment();
	return total.generation > 0 ? curt / total.generation : 0;
}


// Total Curtailment = sum of all curtailment in the last 24h
export async function queryTotalCurtailment() : Promise<number> {
	return scalar(`
		from(bucket: "${bucket}")
			|> range(start: ${rangeStart})
			|> filter(fn: (r) => r._measurement == "grid_residual" and r._field == "curtail")
			|> group()
			|> sum(column: "_value")
	`);
}

// Σ per-step surplus = Σ max(0, generation - consumption) per household
export async function queryTotalSurplus(): Promise<number> {
	return scalar(`
		from(bucket: "${bucket}")
			|> range(start: ${rangeStart})
			|> filter(fn: (r) => r._measurement == "energy")
			|> filter(fn: (r) => r._field == "consumption" or r._field == "generation")
			|> group(columns: ["householdId"])
			|> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
			|> filter(fn: (r) => exists r.generation and exists r.consumption)
			|> map(fn: (r) => ({ _value: if r.generation > r.consumption then r.generation - r.consumption else 0.0 }))
			|> group()
			|> sum(column: "_value")
	`);
}

// Surplus absorbed by p2p = sum of all p2p sold kWh / sum of surplus generation kWh
export async function querySurplusAbsorbedByP2P() : Promise<number> {
	const surplus = await queryTotalSurplus();
	const sold = await queryP2PTradeVolume();
	return surplus > 0 ? sold / surplus : 0;
}


// Claim 3 — "Support reducing CO₂ emissions"
// Total CO₂ (kg)
export async function queryTotalCO2() : Promise<number> {
	const imp = (await queryGridBuy()).reduce((a, r) => a + (r.gridBuy ?? 0), 0);
	return imp * CO2_EMISSION_FACTOR;
}


// CO₂ per household = total_CO2 / N -> Normalized
export async function queryCO2PerHousehold() : Promise<number> {
	const totalCO2 = await queryTotalCO2();
	const n = await scalar(`
		from(bucket: "${bucket}")
			|> range(start: ${rangeStart})
			|> filter(fn: (r) => r._measurement == "energy" and r._field == "consumption")
			|> group()
			|> distinct(column: "householdId")
			|> count()
	`);
	return n > 0 ? totalCO2 / n : 0;
}


// Renewable fraction of load = (self_consumed + p2p_bought) / total_load -> Clean energy share
export async function queryRenewableFractionOfLoad(): Promise<number> {
	return querySelfSufficiencyRate();
}