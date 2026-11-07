import { queryHouseholdsOverview } from '../repositories/household.repository';
import { queryGridTotals, querySettlementTotals } from '../repositories/settlement.repository';


const round = (n: number, d = 3) => Number(n.toFixed(d));
const pct = (a: number, b: number) => (b > 0 ? round((a / b) * 100, 1) : 0);

export async function getHouseholdsOverview(start: Date, stop: Date) {

	const [rows, grid, p2p] = await Promise.all([
		queryHouseholdsOverview(start, stop),
		queryGridTotals(start, stop),
		querySettlementTotals(start, stop),
	]);


	const households = rows.map(r => ({
		householdId: r.householdId,
		consumedKwh: round(r.consumed),
		generatedKwh: round(r.generated),
		netKwh: round(r.generated - r.consumed),
		// share of own demand covered by own generation (0-100)
		selfSufficiencyPct: r.consumed > 0 ? round(Math.min(1, r.generated / r.consumed) * 100, 1) : 0,
		lastSeen: r.lastSeen,
	}));

	// "high consumption" = more than mean + 1 std dev, among households that consumed in the window
	const vals = households.filter(h => h.consumedKwh > 0).map(h => h.consumedKwh);
	const mean = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
	const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length || 1));
	const threshold = mean + std;

	const highConsumption = households
		.filter(h => h.consumedKwh > threshold)
		.sort((a, b) => b.consumedKwh - a.consumedKwh)
		.slice(0, 5);

	const topProducer = households.reduce<typeof households[number] | null>(
		(best, h) => (h.generatedKwh > (best?.generatedKwh ?? 0) ? h : best), null);

	const totalConsumed = households.reduce((a, h) => a + h.consumedKwh, 0);
	const totalGenerated = households.reduce((a, h) => a + h.generatedKwh, 0);

	return {
		households,
		summary: {
			totalConsumedKwh: round(totalConsumed),
			totalGeneratedKwh: round(totalGenerated),
			highConsumptionThresholdKwh: round(threshold),
			highConsumption,
			topProducer,
			// new
			tradedKwh: round(p2p.amount),
			gridImportKwh: round(grid.import),
			curtailKwh: round(grid.curtail),
			communitySelfSufficiencyPct: pct(totalGenerated, totalConsumed),        // can exceed 100 = net exporter
			localSharePct: pct(p2p.amount, p2p.amount + grid.import),               // P2P ÷ (P2P + imported)
			curtailmentRatePct: pct(grid.curtail, totalGenerated),
		},
	};
}