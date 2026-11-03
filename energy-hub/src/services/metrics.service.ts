import { querySelfConsumptionRate, querySelfSufficiencyRate, queryGridReliance, queryP2PTradeVolume, queryP2PParticipation, queryAutarkyHours, queryRenewableFractionOfLoad, queryCO2PerHousehold, queryTotalCurtailment, querySurplusAbsorbedByP2P, queryCurtailmentRate, queryCurtailmentEvents, queryTotalCO2 } from '../repositories/metrics.repository';


// Claim 1 — "Enable entities to be independent producers of their energy"
type IndependentProductionClaimMetrics = {
	selfConsumptionRate: number; // self consumption / total consumption
	selfSufficiencyRate: number; // self consumption / total generation
	gridRelianceRate: number; // grid import / total consumption
	p2pTradeVolume: number; // sum of all p2p sold kwh
	p2pParticipation: number; // number of households that participated in p2p trading
	autarkyHours: number; // number of hours in the last 24h where grid import was 0 and self consumption was > 0
};


// Claim 2 — "Support reducing curtailment cases"
type CurtailmentReductionClaimMetrics = {
	curtailmentEventsFrequency: number; // number of curtailment events in the last 24h
	curtailmentRate: number; // total curtailment / total generation
	totalCurtailment: number; // total curtailment in kWh
	surplusAbsorbedByP2P: number; // total surplus absorbed by p2p trading in kWh
};


// Claim 3 — "Support reducing CO₂ emissions"
type CO2ReductionClaimMetrics = {
	totalCO2: number; // total CO2 emissions in kg
	co2PerHousehold: number; // total CO2 emissions per household in kg
	renewableFractionOfLoad: number; // fraction of load met by renewable energy
};


export async function computeIndpendentProductionClaimMetrics() : Promise<IndependentProductionClaimMetrics> {
	try {
		const selfConsumptionRate = await querySelfConsumptionRate();
		const selfSufficiencyRate = await querySelfSufficiencyRate();
		const gridRelianceRate = await queryGridReliance();
		const p2pTradeVolume = await queryP2PTradeVolume();
		const p2pParticipation = await queryP2PParticipation();
		const autarkyHours = await queryAutarkyHours();

		return {
			selfConsumptionRate,
			selfSufficiencyRate,
			gridRelianceRate,
			p2pTradeVolume,
			p2pParticipation,
			autarkyHours
		} as IndependentProductionClaimMetrics;
	} catch (err: any) {
		console.error('Independent production claim metrics error:', err);
		throw new Error(err.message);
	}
}


export async function computeCurtailmentReductionClaimMetrics() : Promise<CurtailmentReductionClaimMetrics> {
	try {
		const curtailmentEventsFrequency = await queryCurtailmentEvents();
		const curtailmentRate = await queryCurtailmentRate();
		const totalCurtailment = await queryTotalCurtailment();
		const surplusAbsorbedByP2P = await querySurplusAbsorbedByP2P();

		return {
			curtailmentEventsFrequency,
			curtailmentRate,
			totalCurtailment,
			surplusAbsorbedByP2P
		} as CurtailmentReductionClaimMetrics;
	} catch (err: any) {
		console.error('Curtailment reduction claim metrics error:', err);
		throw new Error(err.message);
	}
}


export async function computeCO2ReductionClaimMetrics() : Promise<CO2ReductionClaimMetrics> {
	try {
		const totalCO2 = await queryTotalCO2();
		const co2PerHousehold = await queryCO2PerHousehold();
		const renewableFractionOfLoad = await queryRenewableFractionOfLoad();

		return {
			totalCO2,
			co2PerHousehold,
			renewableFractionOfLoad
		} as CO2ReductionClaimMetrics;
	} catch (err: any) {
		console.error('CO2 reduction claim metrics error:', err);
		throw new Error(err.message);
	}
}
