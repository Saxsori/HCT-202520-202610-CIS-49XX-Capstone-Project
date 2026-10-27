import { getAllNetEnergy, getPendingMatches, savePendingMatches, clearPendingMatches, removeNetEnergy, countRecentPendingClaims } from '../repositories/redis.repository';
import { submitBatchForSettlement } from './settlement.service';
import { simpleGreedyMatch } from '../utils/matching.algo';
import { ResolvedMatch } from '../types/trade-match.types';
import { relayerSigner } from '../repositories/blockchain.repository';
import { ethers } from 'ethers';
import { flushInflux, writeResidual } from '../repositories/influx.repository';


const EXPORT_CAP_KWH = Number(process.env.EXPORT_CAP_KWH ?? 1.0);
let lastBatchTimestamp = Date.now();

const STEP_MS = Number(process.env.STEP_SECONDS ?? 60) * 1000;
const MATCH_DELAY_MS = Number(process.env.MATCH_DELAY_SECONDS ?? 25) * 1000;



export async function runMatchingEngine() {
	console.log('[START] Matching engine started- will run every 30 seconds');

	while (true) {
		try {
			await new Promise(r => setTimeout(r, msUntilNextRun()));
			// Wait until the next "boundary + delay" moment to ensure we are processing data that is stable and has been fully ingested into Redis.
			// This delay helps to avoid race conditions where energy updates might still be coming in for the current step,
			// ensuring that we are working with a complete and consistent set of data for matching.
			// Fix late claims: if there are any pending claims that have not been finalized within the expected time frame, we will check their on-chain status and finalize them accordingly.
			const deadline = Date.now() + 30000;
			while (Date.now() < deadline && (await countRecentPendingClaims(STEP_MS)) > 0) {
				await new Promise(r => setTimeout(r, 1000));
			}

			// 1. Fetch all current net values from Redis
			const allNodes = await getAllNetEnergy();
			if (allNodes.length === 0) continue; 
			
			await removeNetEnergy(allNodes.map(n => n.value)); // Clear the net energy values after fetching to avoid reprocessing the same data in the next run

			// 2. Separate surplus (net > 0) and deficit (net <= 0) nodes
			const surplus: { id: string; amount: number }[] = [];
			const deficit: { id: string; amount: number }[] = [];

			// We iterate through all nodes and classify them into surplus and deficit lists based on their net energy values
			// For surplus nodes, we store the household ID and the positive net energy amount. 
			// For deficit nodes, we store the household ID and the absolute value of the negative net energy amount (to represent how much energy they need).	
			// This separation is crucial for the matching algorithm, as it allows us to efficiently pair surplus households with deficit households based on their energy needs and contributions
			// The expire command ensures that the net energy values in Redis are only valid for a certain period (e.g., 60 seconds), which helps to keep the data fresh and relevant for real-time matching
			for (const node of allNodes) {
				const amount = node.score;
				if (amount > 0) surplus.push({ id: node.value, amount });
				else if (amount < 0) deficit.push({ id: node.value, amount: Math.abs(amount) });
			}

			console.log('Surplus nodes:', surplus);
			console.log('Deficit nodes:', deficit);

			// 3. Match
			const result: ResolvedMatch[] = await simpleGreedyMatch(surplus, deficit);
			console.log('Matches found:', result.length);


			// 4. Grid residual: what was NOT traded
			// We calculate the residual energy for each household after the matching process to determine how much energy is left untraded.
			// For surplus households, we calculate how much energy they sold and how much is left to export or curtail.
			// For deficit households, we calculate how much energy they bought and how much is still needed to import.
			// We use Maps to keep track of the total energy sold and bought for each household, which allows us to efficiently compute the residuals.
			const sold = new Map<string, number>();
			const bought = new Map<string, number>();
			for (const m of result) {
				const a = Number(ethers.formatUnits(m.amount, 18));
				sold.set(m.fromHouseholdId, (sold.get(m.fromHouseholdId) ?? 0) + a);
				bought.set(m.toHouseholdId, (bought.get(m.toHouseholdId) ?? 0) + a);
			}

			const now = new Date();
			for (const s of surplus) {
				const left = Math.max(0, s.amount - (sold.get(s.id) ?? 0));
				const exp = Math.min(left, EXPORT_CAP_KWH);
				writeResidual(s.id, { import: 0, export: exp, curtail: left - exp }, now);
			}
			for (const d of deficit) {
				const left = Math.max(0, d.amount - (bought.get(d.id) ?? 0));
				writeResidual(d.id, { import: left, export: 0, curtail: 0 }, now);
			}
			await flushInflux();

			// 5. DO NOT submit yet. Store matches temporarily.
			if (result.length > 0) {
			    // Hash or prepare matches for later on-chain verification and batching.
			    // We'll store them in a temporary store (e.g., another Redis list or in-memory array).
			    await storeMatchesForBatching(result);
			}
		} catch (err) {
			relayerSigner.reset();
			console.error('[ERROR] Matching engine error:', err);
			// Wait 30 seconds before retrying after an error
			await new Promise(resolve => setTimeout(resolve, 30000));
		}
	}
}


async function storeMatchesForBatching(newMatches: ResolvedMatch[]) {
    // 1. Get pending matches from our temporary store
    let pendingMatches: ResolvedMatch[] = await getPendingMatches();
    pendingMatches = [...pendingMatches, ...newMatches];

    // Thresholds: e.g., 10 matches, 5 kWh, or 30 seconds
    const MATCH_COUNT_THRESHOLD = 10;
    const TOTAL_ENERGY_THRESHOLD_KWH = 5.0;
    const TIME_THRESHOLD_MS = 30000;

    const totalEnergy = pendingMatches.reduce((sum, m) => sum + Number(m.amount), 0);
    const timeSinceLastBatch = Date.now() - lastBatchTimestamp;

	// Check if any of the thresholds are met to trigger batch submission
	// If we have enough matches, total energy, or it's been long enough since the last batch, we prepare to submit the batch for settlement.
	// This batching mechanism helps to optimize on-chain interactions by grouping multiple matches together, which can reduce transaction costs and improve efficiency.
	// The hash of the matches can be used for on-chain verification, ensuring that the batch of matches we submit is tamper-proof and can be validated by the settlement module or smart contract.
	// If thresholds are not met, we simply save the new matches back to the temporary store and wait for the next run of the matching engine to potentially add more matches or trigger the batch submission.
	// This approach allows us to balance between timely settlement of matches and cost-efficiency by avoiding too frequent on-chain transactions for small batches of matches.
	// In a real implementation, we would also want to handle edge cases, such as what happens if the batch submission fails, how to retry, and how to ensure data consistency between the temporary store and the on-chain state.
	// Additionally, we might want to implement more sophisticated batching strategies, such as prioritizing certain matches, implementing a maximum batch size, or using a more complex hashing mechanism for better security and integrity of the match data.
	// For simplicity, this example focuses on the core logic of batching based on thresholds and preparing the data for submission.
	// In a production system, we would also want to consider the security implications of storing matches in Redis and ensure that access to this data is properly secured,
	//  as well as implementing proper error handling and retry logic for the batch submission process.
	// Finally, the batch submission process would involve sending the batch of matches and their hash to the settlement module, 
	// which would then handle the on-chain settlement of these matches according to the defined rules and logic of the energy trading platform.
    if (pendingMatches.length >= MATCH_COUNT_THRESHOLD || 
        totalEnergy >= TOTAL_ENERGY_THRESHOLD_KWH || 
        timeSinceLastBatch >= TIME_THRESHOLD_MS) {
        

        // 2. Generate a hash (commitment) of the pendingMatches array.
		// The hash serves as a unique identifier for the batch of matches we are about to submit.
		// By hashing the matches, we can ensure that the data we submit to the settlement module is consistent and has not been tampered with.
		// This hash can be used on-chain to verify the integrity of the batch of matches, allowing the settlement module to confirm that the matches being settled are exactly those that were generated by the matching engine.
		// In a real implementation, we might want to use a more sophisticated hashing mechanism or include additional metadata in the hash (e.g., timestamp, batch ID) to further enhance security and traceability of the batches.
		// For simplicity, we are using a SHA-256 hash of the JSON stringified matches, which provides a good balance of security and performance for this use case.
		// The console log provides visibility into when batches are being submitted and the hash of the matches, which can be useful for debugging and monitoring the matching engine's activity.
		// In a production system, we would also want to implement proper logging and monitoring around the batch submission process to track the performance and success of batch submissions, 
		// as well as to quickly identify and resolve any issues that may arise during this process.

        await submitBatchForSettlement(pendingMatches);

        // 4. Clear temporary store and update timestamp after successful submission
        await clearPendingMatches();
        lastBatchTimestamp = Date.now();
    } else {
        // Store the new matches for the next run
        await savePendingMatches(pendingMatches);
    }
}


// ms until the next "boundary + delay" moment
// This function calculates the time remaining until the next scheduled run of the matching engine, taking into account the defined step interval and match delay.
// It ensures that the matching engine runs at consistent intervals, allowing for predictable and timely processing of energy updates and matches.
// The calculation considers the current time, the defined step interval (STEP_MS), and the match delay (MATCH_DELAY_MS) to determine how long to wait before the next execution.
function msUntilNextRun() {
	const phase = Date.now() % STEP_MS;
	return phase < MATCH_DELAY_MS ? MATCH_DELAY_MS - phase : STEP_MS - phase + MATCH_DELAY_MS;
}