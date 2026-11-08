import { Router } from 'express';
import { postEnergy, getEnergy, getEnergySummary } from '../controllers/energy.controller';
import { health, influxStatus } from '../controllers/health.controller';
import { getMetrics } from '../controllers/metrics.controller';
import { getDashboard } from '../controllers/dashboard.controller';
import { getHouseholds } from '../controllers/household.controller';
import { getSettlements } from '../controllers/settlement.controller';

export const routes = Router();

routes.get('/health', health);
routes.get('/influxdb/status', influxStatus);
routes.post('/energy', postEnergy);
routes.get('/energy/:householdId/summary', getEnergySummary);
routes.get('/energy/:householdId', getEnergy);
routes.get('/metrics', getMetrics);
routes.get('/dashboard', getDashboard);
routes.get('/households', getHouseholds);
routes.get('/settlements', getSettlements);