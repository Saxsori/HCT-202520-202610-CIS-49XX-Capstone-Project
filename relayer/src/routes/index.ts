import { Router } from 'express';
import { postEnergy, getEnergy } from '../controllers/energy.controller';
import { health, influxStatus } from '../controllers/health.controller';
import { getMetrics } from '../controllers/metrics.controller';


export const routes = Router();

routes.get('/health', health);
routes.get('/influxdb/status', influxStatus);
routes.post('/energy', postEnergy);
routes.get('/energy/:householdId', getEnergy);
routes.get('/metrics', getMetrics);
