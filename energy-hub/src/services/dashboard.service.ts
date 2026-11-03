import { queryP2PBuy, queryP2PTradeVolume, querySelfSufficiencyRate, queryGridReliance } from '../repositories/metrics.repository';
import { env } from '../config/env';
import { DashboardPayload, dayKwh, dayTx, ydayTx, hourly, recent, top, pending, householdsWithData, dataSpan } from '../repositories/dashboard.repository';


const TZ = env.timezone ?? 'UTC';
const WINDOW_DAYS = env.analysisWindowDays ?? 4;

/**
	 * Prepares the dashboard payload by fetching various metrics and data points.
	 * it fetches data concurrently using Promise.all for efficiency.
	 * The payload includes 
	 * daily and hourly transfer data, 
	 * recent transactions, 
	 * top sellers and buyers, 
	 * and data checks.
*/
export async function prepareDashboard(): Promise<DashboardPayload> {
	const [kwh, tx, ytx, hKwh, hTx, rec, sellers, buyers, pend, span, n, bought, sold, ssr, gr] = await Promise.all([
		dayKwh(), dayTx(), ydayTx(), hourly('sum'), hourly('count'), recent(), top('from'), top('to'),
		pending(), dataSpan(), householdsWithData(),
		queryP2PBuy(), queryP2PTradeVolume(), querySelfSufficiencyRate(), queryGridReliance(),
	]);
	return {
		generatedAt: new Date().toISOString(),
		context: {
			emissionFactorKgPerKwh: env.co2EmissionFactor,
			emissionFactorSource: env.co2FactorSource ?? 'placeholder',
			emissionFactorYear: env.co2FactorYear ?? null,
			timezone: TZ, timestepMinutes: env.timestepMinutes ?? 60, analysisWindowDays: WINDOW_DAYS,
			dataFrom: span.from, dataTo: span.to, householdsWithData: n,
		},
		day: { transferKwh: kwh, txCount: tx, txCountYesterdaySoFar: ytx, pendingCount: pend.count, oldestPendingAt: pend.oldest },
		hourly: { transferKwh: hKwh, txCount: hTx },
		recent: rec, topSellers: sellers, topBuyers: buyers,
		dataChecks: {
			p2pBoughtKwh: bought.reduce((a, r) => a + (r.p2pBought ?? 0), 0),
			p2pSoldKwh: sold,
			ssrPlusGridReliance: ssr + gr,
		},
	};
}
