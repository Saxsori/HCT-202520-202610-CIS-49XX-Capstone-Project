import express, { Request, Response } from 'express';
import { InfluxDB, Point } from '@influxdata/influxdb-client';
import { createServer } from 'http';
import { initWebSocket, sendEnergyUpdate } from './websocket';
import { createClient } from 'redis';
import { runMatchingEngine } from './energy/matching-engine';
import { currentEpoch, computeClaimId, resolveHouseholdIdToAddress } from './energy/claim-utils';
import { WalletUser } from './types/admin.types';
import { ethers } from 'ethers';
import EnergyMintAttestorAbi from './contracts/EnergyMintAttestor.json';
import EnergyTokenAbi from './contracts/EnergyToken.json';
import deployment from './contracts/contract-address.json';
import { startMintExecutionListener,  startMintApproverListener, startTokenMintListener } from './listener/mint-listener';


const EMA_CONTRACT_ADDRESS = deployment.EnergyMintAttestor;
const ET_CONTRACT_ADDRESS = deployment.EnergyToken;

const provider = new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL!);
const wallet = new ethers.Wallet(process.env.WALLET_ADDRESS_R_PRIVATE_KEY!, provider);

const minAttestorContract = new ethers.Contract(EMA_CONTRACT_ADDRESS, EnergyMintAttestorAbi.abi, wallet);
const tokenContract = new ethers.Contract(ET_CONTRACT_ADDRESS, EnergyTokenAbi.abi, wallet);


interface EnergyUpdate {
	timestamp: string;        // ISO 8601 format, e.g. "2025-05-02T14:30:00Z"
	consumption: number;      // power or energy value (e.g., kWh)
	generation: number;       // power or energy value (e.g., kWh)
	householdId: string;      // unique identifier for the household
}

const app = express();

// resolveHouseholdIdToAddress('HH-0359')
// 	.then(walletUser => {
//     	console.log('Resolved address:', walletUser);
// 	})
// 	.catch(error => {
//     	console.error('Failed to resolve household:', error);
// 	});
	
// Redis client
export const redisClient = createClient({
	url: 'redis://redis:6379'
});

redisClient.on('error', (err) => console.error('Redis error:', err));
redisClient.on('connect', () => console.log('✅ Redis connected'));


// config 
const PORT = process.env.PORT || 3000;
const url = process.env.INFLUXDB_URL;
const token = process.env.INFLUXDB_TOKEN;
const org = process.env.INFLUXDB_ORG;
const bucket = process.env.INFLUXDB_BUCKET;

// Validate InfluxDB config
if (!url || !token || !org || !bucket) {
	console.error('Missing required InfluxDB environment variables');
	process.exit(1);
}

// Initialize InfluxDB client
const influxDB = new InfluxDB({ url, token });
const writeApi = influxDB.getWriteApi(org, bucket);
const queryApi = influxDB.getQueryApi(org);

// Middleware to parse JSON bodies
app.use(express.json());


// Health check endpoint to verify server is running
app.get('/health', (_req: Request, res: Response) => {
	res.status(200).json({ status: 'ok' });
});


// Write data endpoint to receive energy updates from clients and store them in InfluxDB
app.post('/energy', async (req: Request, res: Response) => {
	console.log('[POST] /energy request received, body:', req.body);

	try {
		const update: EnergyUpdate = req.body;

		// Validate required fields (allowing 0 values for consumption/generation)
		// Note: We check for undefined instead of falsy to allow 0 values
		// Also ensure householdId is provided and not an empty string
		// This validation ensures that householdId is a non-empty string and that consumption and generation are provided (even if they are 0)
		// This is important to prevent invalid data from being written to InfluxDB
		// Later on, we can enhance this validation to check for valid timestamp formats or value ranges if needed
		// and we can use a library like Joi or Yup for more robust validation in a real application
		if (!update.householdId || update.consumption === undefined || update.generation === undefined) {
			return res.status(400).json({
			error: 'Missing required fields: householdId, consumption, generation'
			});
		}

		// ! we need to attest the energy surplus before sending it to any where else
		// sendEnergyUpdate(update.householdId, {
		// 	householdId: update.householdId,
		// 	consumption: update.consumption,
		// 	generation: update.generation,
		// 		// net energy (positive if generation exceeds consumption)
		// 	net: update.generation - update.consumption,
		// 	timestamp: update.timestamp || new Date().toISOString()
		// });


		// ? consumption/deficit: no attestation needed, we can send it to the matching engine directly
		// Update net energy in Redis sorted set for matching engine
		// The score is negative consumption to prioritize households with lower consumption in the matching engine
		// This allows the matching engine to efficiently find households with surplus energy to match with those in need
		// The householdId is used as the value in the sorted set, allowing us to quickly retrieve the household with the lowest consumption when needed
		// Using a sorted set in Redis provides O(log(N)) complexity for insertion and retrieval, making it efficient for real-time energy matching scenarios
		await redisClient.zAdd('energy:net', {
			score: - update.consumption,
			value: update.householdId
		});


		// ? production/surplus: we need to attest the energy surplus before sending it to any where else
		// 
		if (update.generation > 0) {
			const epoch = currentEpoch(update.timestamp ? new Date(update.timestamp).getTime() : Date.now(), 10);
			const claimId = computeClaimId(update.householdId, epoch);

			const walletUser = await resolveHouseholdIdToAddress(update.householdId);
			console.log('Resolved address:', walletUser.wallet_address);
			if (!walletUser) {
				console.error(`[ERROR] No wallet user found for householdId=${update.householdId}. Cannot publish production claim.`);
				return;
			}

			const mintAmount = ethers.parseUnits(update.generation.toString(), 18);
			const mintData = tokenContract.interface.encodeFunctionData("mint", [walletUser.wallet_address, mintAmount]);
			console.log(`[INFO] Minting data prepared for claimId=${claimId}, householdId=${update.householdId}, amount=${update.generation}, epoch=${epoch}`);
			// console.log('Mint data: mintData:', mintData, 'mintAmount:', mintAmount);

			const tx = await minAttestorContract.submitClaim(claimId, walletUser.wallet_address, mintAmount, mintData);
			await tx.wait();
			console.log(`[SUCCESS] Submitted energy claim: claimId=${claimId}, householdId=${update.householdId}, amount=${update.generation}, epoch=${epoch}, txHash=${tx.hash}`);

			// const walletUser: WalletUser = await resolveHouseholdIdToAddress(update.householdId);
			await redisClient.publish('production:claims', JSON.stringify({
				claimId: claimId,
				householdId: update.householdId,
				amount: update.generation,
				epoch: epoch,
			}));

			console.log(`[Relayer] published production claim ${claimId} for ${update.householdId}: ${update.generation}kW, epoch: ${epoch}`);
		}
	

		// Create a new InfluxDB point
		// point means a single data record in InfluxDB, representing a measurement with associated tags and fields
		// In this case, we create a point for the "energy" measurement, with tags for householdId and fields for consumption and generation
		// We also optionally set the timestamp if provided, otherwise it will default to the server's current time when written to InfluxDB
		// This structure allows us to efficiently store and query energy data for different households over time
		let point = new Point('energy')
			.tag('householdId', update.householdId)
			.floatField('consumption', update.consumption)
			.floatField('generation', update.generation);


		// Use provided timestamp or default to server now
		// If the client provides a timestamp, we use it; otherwise, InfluxDB will assign the current server time when the point is written
		// This allows for accurate time-series data even if the client is in a different timezone or has its own clock
		if (update.timestamp) {
			point = point.timestamp(new Date(update.timestamp));
		}

		console.log('Writing point:', point.toLineProtocol());


		// Write the point to InfluxDB
		// The writeApi.writePoint() method queues the point for writing, and writeApi.flush() ensures that all queued points are sent to InfluxDB immediately
		// This is important for real-time data processing, as it minimizes the delay between receiving the data and it being available in InfluxDB for querying
		writeApi.writePoint(point);
		await writeApi.flush();

		// Respond with success and echo back some of the data for confirmation
		// The response includes the householdId and timestamp (either provided or generated) to confirm that the data was stored correctly
		// In a real application, we might also include the generated point ID or other metadata if needed
		// This response structure allows clients to easily confirm that their data was received and stored, and it provides a reference for the timestamp of the stored data
		// Note: In a production application, we might want to handle potential errors from InfluxDB more gracefully, such as retrying on transient errors or providing more detailed error messages to the client
		// For simplicity, this example assumes that the write operation will succeed if the required fields are present
		res.status(201).json({
			message: 'Energy data stored',
			householdId: update.householdId,
			timestamp: update.timestamp || new Date().toISOString()
		});
	} catch (err: any) {
		// Log the error and respond with a 500 status code and error message
		// This catch block will handle any unexpected errors that occur during the processing of the request, such as issues with InfluxDB connectivity or data formatting errors
		// By logging the error, we can diagnose issues in the server logs, and by responding with a 500 status code, we inform the client that something went wrong on the server side
		// The error message included in the response can provide additional context to the client about what went wrong, which can be helpful for debugging or informing users of issues
		console.error('Write error:', err);
		res.status(500).json({ error: err.message });
	}
});



// Query data for a specific household, with optional time range
app.get('/energy/:householdId', async (req: Request, res: Response) => {
	try {
		const { householdId } = req.params;
		const { from = '-24h' } = req.query; // default last 24 hours


		// Construct a Flux query to retrieve energy data for the specified household and time range
		// The query filters the data from the specified bucket, selects the "energy" measurement, and filters by householdId
		// It also pivots the data to have a more convenient format for the client, with timestamps as rows and fields as columns
		// The 'from' parameter allows clients to specify a custom time range for their queries, such as '-1h' for the last hour or '-7d' for the last week
		// range(start: ${from}) means that we want to retrieve data starting from the specified time relative to now (e.g., '-1h' means 1 hour ago)
		// filter(fn: (r) => r._measurement == "energy") ensures that we only get data from the "energy" measurement, which is where we store our energy data
		// filter(fn: (r) => r.householdId == "${householdId}") ensures that we only get data for the specified householdId, which is a tag in our InfluxDB schema
		// pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value") transforms the data from a long format (where each field is a separate row) to a wide format (where each field is a separate column), making it easier for clients to consume
		// pivot means that we want to rearrange the data so that each unique timestamp becomes a row, and the different fields (consumption and generation) become columns with their corresponding values
		const fluxQuery = `
			from(bucket: "${bucket}")
			|> range(start: ${from})
			|> filter(fn: (r) => r._measurement == "energy")
			|> filter(fn: (r) => r.householdId == "${householdId}")
			|> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
		`;

		// Execute the query and collect results
		// The queryApi.collectRows() method executes the Flux query and collects the results into an array of objects, where each object represents a row of data with the timestamp and field values
		// This allows us to easily return the data to the client in a structured format, such as JSON
		// The results will include the timestamp (as _time) and the corresponding consumption and generation values for each record that matches the query criteria
		const results = await queryApi.collectRows(fluxQuery);
		// Respond with the query results
		// The response includes an array of records, where each record contains the timestamp and the corresponding energy data (consumption and generation) for the specified household and time range
		// This allows clients to easily visualize or analyze the energy data for their household over time
		res.status(200).json(results);
	} catch (err: any) {
		console.error('Query error:', err);
		res.status(500).json({ error: err.message });
	}
});



// InfluxDB connectivity check endpoint to verify that the server can connect to InfluxDB
// This endpoint attempts to execute a simple query against InfluxDB (buckets()) to check if the connection is working	
app.get('/influxdb/status', async (_req: Request, res: Response) => {
	try {
		await queryApi.collectRows('buckets()');
		res.status(200).json({ influxdb: 'connected' });
	} catch (err: any) {
		res.status(503).json({ influxdb: 'disconnected', error: err.message });
	}
});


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
			await queryApi.collectRows('buckets()');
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
	await redisClient.connect();

	const httpServer = createServer(app);
	initWebSocket(httpServer);

	httpServer.listen(PORT, () => {
		console.log(`🚀 Server + WebSocket running on port ${PORT}`);
		console.log('http://localhost:' + PORT);
		console.log('http://localhost:' + PORT + '/health');
		console.log('http://localhost:' + PORT + '/influxdb/status');
		console.log('Available endpoints:');
		console.log(`   POST /energy/:householdId           - store energy data`);
		console.log(`   GET  /energy/:householdId?from=-1h  - retrieve data`);
	
		// curl examples for testing the endpoints
		console.log('\nExample curl commands:');
		console.log(`   curl -X POST http://localhost:${PORT}/energy -H "Content-Type: application/json" -d '{"householdId": "test", "consumption": 5.5, "generation": 2.3, "timestamp": "2025-05-02T14:30:00Z"}'`);
		console.log(`   curl http://localhost:${PORT}/energy/test?from=-1h`);
	});
	// start mint listener for attestation contract
	startMintExecutionListener(provider, EMA_CONTRACT_ADDRESS)
	startMintApproverListener(provider, EMA_CONTRACT_ADDRESS)
	startTokenMintListener(provider, ET_CONTRACT_ADDRESS)
	// runMatchingEngine().catch(err => {
	// 	console.log('Fatal error in matching engine:', err);
	// });
}




startServer().catch(console.error);
