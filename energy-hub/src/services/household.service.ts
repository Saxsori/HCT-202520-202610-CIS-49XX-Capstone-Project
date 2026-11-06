import { queryHouseholdsOverview } from '../repositories/household.repository';

const round = (n: number, d = 3) => Number(n.toFixed(d));

export async function getHouseholdsOverview(from: string) {
	const rows = await queryHouseholdsOverview(from);

	const households = rows.map(r => ({
		householdId: r.householdId,
		type: r.generated > 0 ? 'prosumer' : 'consumer',
		consumedKwh: round(r.consumed),
		generatedKwh: round(r.generated),
		netKwh: round(r.generated - r.consumed),
		// share of own demand covered by own generation (0-100)
		selfSufficiencyPct: r.consumed > 0 ? round(Math.min(1, r.generated / r.consumed) * 100, 1) : 0,
		lastSeen: r.lastSeen,
	}));

	// "high consumption" = more than mean + 1 std dev across households
	const vals = households.map(h => h.consumedKwh);
	const mean = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
	const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length || 1));
	const threshold = mean + std;

	const highConsumption = households
		.filter(h => h.consumedKwh > threshold)
		.sort((a, b) => b.consumedKwh - a.consumedKwh)
		.slice(0, 5);

	const topProducer = households.reduce<typeof households[number] | null>(
		(best, h) => (h.generatedKwh > (best?.generatedKwh ?? 0) ? h : best), null);

	return {
		from,
		households,
		summary: {
			total: households.length,
			prosumers: households.filter(h => h.type === 'prosumer').length,
			consumers: households.filter(h => h.type === 'consumer').length,
			totalConsumedKwh: round(vals.reduce((a, b) => a + b, 0)),
			totalGeneratedKwh: round(households.reduce((a, h) => a + h.generatedKwh, 0)),
			highConsumptionThresholdKwh: round(threshold),
			highConsumption,
			topProducer,
		},
	};
}