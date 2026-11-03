import { Request, Response } from 'express';
import { computeIndpendentProductionClaimMetrics, computeCO2ReductionClaimMetrics, computeCurtailmentReductionClaimMetrics } from '../services/metrics.service';


export async function getMetrics(req: Request, res: Response) {
	try {
		const independentProductionClaimMetrics = await computeIndpendentProductionClaimMetrics();
		const curtailmentReductionClaimMetrics = await computeCurtailmentReductionClaimMetrics();
		const co2ReductionClaimMetrics = await computeCO2ReductionClaimMetrics();
		console.log(`[EnergyHub] [Metrics Controller] Computed metrics: ${JSON.stringify({ independentProductionClaimMetrics, curtailmentReductionClaimMetrics, co2ReductionClaimMetrics })}`);
		res.status(200).json({
			independentProductionClaimMetrics,
			curtailmentReductionClaimMetrics,
			co2ReductionClaimMetrics
		});
	} catch (err: any) {
		console.error('Error computing metrics:', err);
		res.status(500).json({ error: err.message });
	}
}
