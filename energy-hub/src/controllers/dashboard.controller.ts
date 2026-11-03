import { DashboardPayload } from '../repositories/dashboard.repository';
import { prepareDashboard } from '../services/dashboard.service';
import { Request, Response } from 'express';



export async function getDashboard(req: Request, res: Response) {
	try {
		const dashboardData: DashboardPayload = await prepareDashboard();
		res.status(200).json(dashboardData);
	} catch (err: any) {
		console.error('Dashboard retrieval error:', err);
		res.status(500).json({ error: err.message });
	}
}
