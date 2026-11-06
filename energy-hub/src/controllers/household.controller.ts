import { Request, Response } from 'express';
import { getHouseholdsOverview } from '../services/household.service';

export async function getHouseholds(req: Request, res: Response) {
	const from = String(req.query.from ?? '-24h');
	if (!/^-\d+[smhdw]$/.test(from)) return res.status(400).json({ error: "Invalid 'from', use e.g. -1h or -7d" });

	try {
		res.status(200).json(await getHouseholdsOverview(from));
	} catch (err: any) {
		console.error('Households query error:', err);
		res.status(500).json({ error: err.message });
	}
}