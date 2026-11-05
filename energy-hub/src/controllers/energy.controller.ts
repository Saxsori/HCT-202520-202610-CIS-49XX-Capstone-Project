import { Request, Response } from 'express';
import { EnergyUpdate } from '../types/energy.types';
import { ingestEnergyUpdate, getHouseholdHistory, getHouseholdTotals } from '../services/energy.service';


// Write data endpoint to receive energy updates from clients and store them in InfluxDB
export async function postEnergy(req: Request, res: Response) {
	const update: EnergyUpdate = req.body;

	// Later on, we can enhance this validation to check for valid timestamp formats or value ranges if needed
	// and we can use a library like Joi or Yup for more robust validation in a real application
	if (!update.householdId || update.consumption === undefined || update.generation === undefined) {
		return res.status(400).json({ error: 'Missing required fields: householdId, consumption, generation' });
	}

	try {
		const ts = await ingestEnergyUpdate(update);
		res.status(201).json({ message: 'Energy data stored', householdId: update.householdId, timestamp: ts.toISOString() });
	} catch (err: any) {
		console.error('Write error:', err);
		res.status(500).json({ error: err.message });
	}
}

export async function getEnergy(req: Request, res: Response) {
	const { householdId } = req.params;
	const from = String(req.query.from ?? '-24h');

	// these go into a Flux query, so only allow safe values
	if (!/^[\w.-]+$/.test(householdId)) return res.status(400).json({ error: 'Invalid householdId' });
	if (!/^-\d+[smhdw]$/.test(from)) return res.status(400).json({ error: "Invalid 'from', use e.g. -1h or -7d" });

	try {
		// Respond with the query results
		// The response includes an array of records, where each record contains the timestamp and the corresponding energy data (consumption and generation) for the specified household and time range
		// This allows clients to easily visualize or analyze the energy data for their household over time
		res.status(200).json(await getHouseholdHistory(householdId, from));
	} catch (err: any) {
		console.error('Query error:', err);
		res.status(500).json({ error: err.message });
	}
}

// Totals for one time window, the client sends the window so "today" and "this month" follow the user's timezone
// e.g. GET /energy/HH-001/summary?start=2026-10-27T00:00:00.000Z&stop=2026-10-27T15:30:00.000Z
export async function getEnergySummary(req: Request, res: Response) {
	const { householdId } = req.params;
	const start = new Date(String(req.query.start));
	const stop = req.query.stop ? new Date(String(req.query.stop)) : new Date();

	if (!/^[\w.-]+$/.test(householdId)) return res.status(400).json({ error: 'Invalid householdId' });
	if (isNaN(start.getTime()) || isNaN(stop.getTime()) || start >= stop) {
		return res.status(400).json({ error: "Invalid 'start'/'stop', use ISO 8601 dates with start < stop" });
	}

	try {
		res.status(200).json(await getHouseholdTotals(householdId, start, stop));
	} catch (err: any) {
		console.error('Summary query error:', err);
		res.status(500).json({ error: err.message });
	}
}
