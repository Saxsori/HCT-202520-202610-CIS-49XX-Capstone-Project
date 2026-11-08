import { Request, Response } from 'express';
import { getHouseholdsOverview } from '../services/household.service';

// e.g. GET /households?start=2026-11-01T00:00:00.000Z&stop=2026-11-07T12:00:00.000Z
export async function getHouseholds(req: Request, res: Response) {
	const start = new Date(String(req.query.start));
	const stop = req.query.stop ? new Date(String(req.query.stop)) : new Date();

	if (isNaN(start.getTime()) || isNaN(stop.getTime()) || start >= stop) {
		return res.status(400).json({ error: "Invalid 'start'/'stop', use ISO 8601 dates with start < stop" });
	}

	try {
		res.status(200).json(await getHouseholdsOverview(start, stop));
	} catch (err: any) {
		console.error('Households query error:', err);
		res.status(500).json({ error: err.message });
	}
}