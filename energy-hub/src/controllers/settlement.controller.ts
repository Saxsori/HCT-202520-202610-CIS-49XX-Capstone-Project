import { Request, Response } from 'express';
import { getSettlementsOverview } from '../services/settlement.service';

const MAX_RANGE_MS = 366 * 24 * 3600 * 1000;

// e.g. GET /settlements?start=2026-11-01T00:00:00Z&stop=2026-11-07T12:00:00Z&household=HH-0001&page=2&pageSize=20
export async function getSettlements(req: Request, res: Response) {
	const start = new Date(String(req.query.start));
	const stop = req.query.stop ? new Date(String(req.query.stop)) : new Date();
	const household = req.query.household ? String(req.query.household) : undefined;
	const page = Number.parseInt(String(req.query.page ?? '1'), 10);
	const pageSize = Number.parseInt(String(req.query.pageSize ?? '20'), 10);

	if (isNaN(start.getTime()) || isNaN(stop.getTime()) || start >= stop) {
		return res.status(400).json({ error: "Invalid 'start'/'stop', use ISO 8601 dates with start < stop" });
	}
	if (stop.getTime() - start.getTime() > MAX_RANGE_MS) {
		return res.status(400).json({ error: 'Range is limited to 366 days' });
	}
	if (household && !/^[A-Za-z0-9_-]+$/.test(household)) return res.status(400).json({ error: 'Invalid household' });
	if (!Number.isInteger(page) || page < 1) return res.status(400).json({ error: 'Invalid page' });
	if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) return res.status(400).json({ error: 'pageSize must be 1-100' });

	try {
		res.status(200).json(await getSettlementsOverview({ start, stop, household, page, pageSize }));
	} catch (err: any) {
		console.error('Settlements query error:', err);
		res.status(500).json({ error: err.message });
	}
}
