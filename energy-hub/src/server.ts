import { createServer } from 'http';
import { initWebSocket } from './sockets';
import { runMatchingEngine } from './services/matching.service';
import { startMintExecutionListener,  startMintApproverListener, startTokenMintListener } from './listeners/mint.listener';
import { energyhubSigner, provider, eventProvider } from './repositories/blockchain.repository';
import { pingInflux } from './repositories/influx.repository';
import { env } from './config/env';
import { app } from './app';
import { connectRedis } from './repositories/redis.repository';
import { startClaimSweeper } from './services/claim.service';
import { startEnergyMatchSettledListener } from './listeners/settle.listener';
import { WATCHDOG_INTERVAL_MS } from './config/timing';



// Waits for InfluxDB to respond before the server starts.
// If it never becomes ready, we log an error and start anyway so the
// server can recover once InfluxDB comes up.
async function waitForInflux() {
	const maxRetries = 30;
	const delayMs = 2000;

	for (let i = 0; i < maxRetries; i++) {
		try {
			await pingInflux();
			console.log('[EnergyHub]✅ Successfully connected to InfluxDB');
			return;
		} catch {
			console.log(`[EnergyHub] Waiting for InfluxDB... (${i + 1}/${maxRetries})`);
			if (i === maxRetries - 1) {
				console.error('Error: InfluxDB not ready - starting server anyway.');
				return;
			}
			await new Promise(resolve => setTimeout(resolve, delayMs));
		}
	}
}


// Hardhat's chain is in-memory: if it restarts, the block number drops back
// and every event filter the energyhub created becomes invalid. ethers only logs
// "results is not iterable" and keeps polling the dead filters, so we exit and
// let Docker (restart: always) bring the energyhub back with fresh filters.
function startChainWatchdog() {
	let lastSeenBlock = 0;

	setInterval(async () => {
		try {
			const current = await provider.getBlockNumber();
			if (current < lastSeenBlock) {
				console.error('[Watchdog] chain was reset, exiting so Docker restarts the energyhub');
				energyhubSigner.reset();
				process.exit(1);
			}
			lastSeenBlock = current;
		} catch (err: any) {
			console.error('[Watchdog] RPC unreachable:', err.message);
		}
	}, WATCHDOG_INTERVAL_MS);
}


async function startServer() {
	await waitForInflux();
	await connectRedis();

	const httpServer = createServer(app);
	initWebSocket(httpServer);

	httpServer.listen(env.port, () => {
		console.log(`[EnergyHub]🚀 Server + WebSocket running on port ${env.port}`);
		console.log('[EnergyHub]http://localhost:' + env.port);
		console.log('[EnergyHub]http://localhost:' + env.port + '/health');
		console.log('[EnergyHub]http://localhost:' + env.port + '/influxdb/status');
		console.log('[EnergyHub]Available endpoints:');
		console.log(`[EnergyHub]   POST /energy/:householdId           - store energy data`);
		console.log(`[EnergyHub]   GET  /energy/:householdId?from=-1h  - retrieve data`);
	
		// curl examples for testing the endpoints
		console.log('[EnergyHub]\nExample curl commands:');
		console.log(`[EnergyHub]   curl -X POST http://localhost:${env.port}/energy -H "Content-Type: application/json" -d '{"householdId": "test", "consumption": 5.5, "generation": 2.3, "timestamp": "2025-05-02T14:30:00Z"}'`);
		console.log(`[EnergyHub]   curl http://localhost:${env.port}/energy/test?from=-1h`);
	});

	// start listeners and services
	startMintExecutionListener(eventProvider);
	startMintApproverListener(eventProvider);
	startTokenMintListener(eventProvider);
	startEnergyMatchSettledListener();
	startChainWatchdog();
	startClaimSweeper();

	runMatchingEngine().catch(err => {
		console.log('[EnergyHub]Fatal error in matching engine:', err);
		energyhubSigner.reset();
		process.exit(1);
	});
}


startServer().catch(err => {
	energyhubSigner.reset();
	console.error('Fatal error starting server:', err);
	process.exit(1);
});

