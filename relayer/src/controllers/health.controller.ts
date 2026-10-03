import { Request, Response } from 'express';
import { isInfluxConnected } from '../repositories/influx.repository';


export const health = (_req: Request, res: Response) => {
	res.status(200).json({ status: 'ok' });
};

export async function influxStatus(_req: Request, res: Response) {
	const ok = await isInfluxConnected();
	res.status(ok ? 200 : 503).json({ influxdb: ok ? 'connected' : 'disconnected' });
}