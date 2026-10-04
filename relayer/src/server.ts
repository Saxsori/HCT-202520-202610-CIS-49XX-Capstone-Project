import { createServer } from 'http';
import { initWebSocket } from './sockets';
import { runMatchingEngine } from './services/matching.service';
import { startMintExecutionListener,  startMintApproverListener, startTokenMintListener } from './listeners/mint.listener';
import { relayerSigner, provider } from './repositories/blockchain.repository';
import { pingInflux } from './repositories/influx.repository';
import { env } from './config/env';
import { app } from './app';
import { connectRedis } from './repositories/redis.repository';


// Start the server after confirming InfluxDB connectivity
// The startServer function includes a retry mechanism to check for InfluxDB connectivity before starting the Express server
// This is important to ensure that the server is fully operational and can handle requests that depend on InfluxDB from the moment it starts
// The function will attempt to connect to InfluxDB multiple times with a delay between attempts, and it will log the status of each attempt
// If InfluxDB is not ready after the maximum number of retries, it will log an error but still start the server, 
// allowing it to handle requests and potentially recover when InfluxDB becomes available
async function startServer() {
	const maxRetries = 30;
	const delayMs = 2000;
	for (let i = 0; i < maxRetries; i++) {
		try {
			await pingInflux();
			console.log('✅ Successfully connected to InfluxDB');
			break;
		} catch (err) {
			console.log(`Waiting for InfluxDB... (${i + 1}/${maxRetries})`);
			if (i === maxRetries - 1) {
				console.error('Error: InfluxDB not ready - starting server anyway.');
			}
			await new Promise(resolve => setTimeout(resolve, delayMs));
		}
	}
	connectRedis();

	const httpServer = createServer(app);
	initWebSocket(httpServer);

	httpServer.listen(env.port, () => {
		console.log(`🚀 Server + WebSocket running on port ${env.port}`);
		console.log('http://localhost:' + env.port);
		console.log('http://localhost:' + env.port + '/health');
		console.log('http://localhost:' + env.port + '/influxdb/status');
		console.log('Available endpoints:');
		console.log(`   POST /energy/:householdId           - store energy data`);
		console.log(`   GET  /energy/:householdId?from=-1h  - retrieve data`);
	
		// curl examples for testing the endpoints
		console.log('\nExample curl commands:');
		console.log(`   curl -X POST http://localhost:${env.port}/energy -H "Content-Type: application/json" -d '{"householdId": "test", "consumption": 5.5, "generation": 2.3, "timestamp": "2025-05-02T14:30:00Z"}'`);
		console.log(`   curl http://localhost:${env.port}/energy/test?from=-1h`);
	});
	// start mint listener for attestation contract
	startMintExecutionListener(provider)
	startMintApproverListener(provider)
	startTokenMintListener(provider)
	runMatchingEngine().catch(err => {
		relayerSigner.reset();
		console.log('Fatal error in matching engine:', err);
	});
}


startServer().catch(err => {
	relayerSigner.reset();
	console.error('Fatal error starting server:', err);
	process.exit(1);
});
