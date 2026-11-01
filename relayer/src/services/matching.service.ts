import { ethers } from 'ethers';
import { getDueSteps, takeStep, countStepClaims } from '../repositories/redis.repository';
import { settleMatches, SettleResult } from './settlement.service';
import { simpleGreedyMatch } from '../utils/matching.algo';
import { ResolvedMatch } from '../types/trade-match.types';
import { relayerSigner } from '../repositories/blockchain.repository';
import { flushInflux, writeMatch, writeResidual, writeEnergySettlement } from '../repositories/influx.repository';
import { CLOSE_DELAY_MS, CLAIM_WAIT_MS, ENGINE_POLL_MS, EXPORT_CAP_KWH, P2P_ENABLED, STEP_MS } from '../config/timing';


const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const round6 = (x: number) => Math.round(x * 1e6) / 1e6;


export async function runMatchingEngine() {
	console.log(`[Engine] step=${STEP_MS}ms closeDelay=${CLOSE_DELAY_MS}ms claimWait=${CLAIM_WAIT_MS}ms exportCap=${EXPORT_CAP_KWH}kWh p2p=${P2P_ENABLED}`);

	while (true) {
		try {
			// 1. Get the list of due steps that are ready to be processed by the matching engine.
			// getting it from Redis ensures that we only process steps that have been seen and are ready for matching.
			// passing Date.now() - CLOSE_DELAY_MS ensures that we only consider steps that were first seen before the current time minus the close delay,
			// allowing for late-arriving claims to be included in the matching process.
			// A step is considered due if it was first seen before the current time minus the CLOSE_DELAY_MS.
			// This ensures that we wait for a sufficient amount of time to allow all households to submit their energy data for the step.
			const due = await getDueSteps(Date.now() - CLOSE_DELAY_MS);
			// If there are no due steps, we wait for a short period (ENGINE_POLL_MS) before checking again.
			// This prevents the matching engine from consuming too much CPU when there are no steps to process.
			if (due.length === 0) { await sleep(ENGINE_POLL_MS); continue; }
			// For each due step, we call runStep to process the step.
			// This involves matching surplus and deficit households, settling the matches, and writing the results to InfluxDB.
			for (const stepTs of due) await runStep(stepTs);
		} catch (err) {
			// If an error occurs in the matching engine loop, 
			// we reset the relayer signer's nonce to ensure that subsequent transactions are sent correctly.
			// if we don't reset the nonce, we may encounter issues with transaction ordering and nonce mismatches,
			// which can lead to failed transactions and inconsistent state.
			relayerSigner.reset();
			console.error('[Engine] error in matching engine loop:', err);
			await sleep(5000);
		}
	}
}


async function runStep(stepTs: number) {
	// run step is responsible for processing a single step of the matching engine.
	// deadline is calculated as the current time plus CLAIM_WAIT_MS, which is the maximum time we will wait for pending claims to be resolved before proceeding with matching.
	// We enter a loop that continues until the current time is less than the deadline and there are still pending claims for the step.
	// If there are still pending claims after the deadline, we log a warning and proceed with matching without those claims.
	const deadline = Date.now() + CLAIM_WAIT_MS;
	while (Date.now() < deadline && (await countStepClaims(stepTs)) > 0) await sleep(500);
	// If there are still pending claims after the deadline, we log a warning and proceed with matching without those claims.
	// countStepClaims returns the number of pending claims for the step, and if it is greater than 0, we log a warning indicating that there are still pending claims and that we will proceed with matching without them.
	const stillPending = await countStepClaims(stepTs);
	if (stillPending > 0) console.warn(`[Engine] step ${new Date(stepTs).toISOString()}: ${stillPending} claim(s) still pending, matching without them (they enter later as no-P2P)`);

	// We then call takeStep to atomically read and delete the step data from Redis.
	// takeStep returns an array of nodes, where each node contains the household ID and its net energy (generation - consumption) for the step.
	// If there are no nodes (i.e., no households submitted data for the step), we return early and do not process the step further.
	const nodes = await takeStep(stepTs);
	if (nodes.length === 0) return;

	// We then call processStep to perform the matching and settlement for the step.
	// processStep takes the step timestamp and the array of nodes as input and performs the following tasks:
	// 1. Classifies households into surplus, deficit, or neutral based on their net energy.
	// 2. If P2P trading is enabled and there are both surplus and deficit households, it calls simpleGreedyMatch to find matches between them.
	// 3. Calls settleMatches to settle the matches found in the previous step.
	// 4. Writes residual points to InfluxDB for each household based on their remaining surplus or deficit after the matches have been settled.
	try {
		await processStep(stepTs, nodes);
	} catch (err) {
		console.error(`[Engine] processing step ${new Date(stepTs).toISOString()} failed, data of this step is lost:`, err);
	}
}


async function processStep(stepTs: number, nodes: { value: string; score: number }[]) {
	const stepDate = new Date(stepTs);

	const surplus: { id: string; amount: number }[] = [];
	const deficit: { id: string; amount: number }[] = [];
	const neutral: string[] = [];

	// We iterate over the nodes and classify them into surplus, deficit, or neutral based on their net energy.
	for (const n of nodes) {
		const a = round6(n.score);
		if (a > 0) surplus.push({ id: n.value, amount: a });
		else if (a < 0) deficit.push({ id: n.value, amount: -a });
		else neutral.push(n.value);
	}

	// 1. If P2P trading is enabled and there are both surplus and deficit households, we call simpleGreedyMatch to find matches between them.
	// simpleGreedyMatch takes the surplus and deficit arrays and returns an array of ResolvedMatch objects representing the matches found.
	let matches: ResolvedMatch[] = [];
	if (P2P_ENABLED && surplus.length > 0 && deficit.length > 0) {
		try { matches = await simpleGreedyMatch(surplus, deficit); }
		catch (err) { console.error('[Engine] matching failed, step goes without P2P:', err); }
	}

	// 2. settle (awaited, so the residual reflects what really settled)
	// We call settleMatches to settle the matches found in the previous step.
	// settleMatches takes the array of ResolvedMatch objects and returns an array of SettleResult objects indicating the outcome of each match settlement.
	// If an error occurs during settlement, we log the error and proceed with the step without P2P trading.
	let results: SettleResult[] = matches.map(() => ({ settled: false, status: 'failed' as const, reason: 'settlement error' }));
	if (matches.length > 0) {
		try { results = await settleMatches(matches); }
		catch (err) { console.error('[Engine] settlement threw, step goes without P2P:', err); }
	}

	// 3. sold and bought maps are used to track the total amount of energy sold and bought by each household during the step.
	// We iterate over the matches and update the sold and bought maps based on the outcome of each match settlement.
	// For each match, we write a match point to InfluxDB using writeMatch, indicating the households involved, the amount of energy traded, the settlement status, and any reason for failure.
	// If a match was settled successfully, we also write an energy settlement point to InfluxDB using writeEnergySettlement, indicating the households involved, the amount of energy traded, the unit price, the total payment, and the transaction hash.
	const sold = new Map<string, number>();
	const bought = new Map<string, number>();
	matches.forEach((m, i) => {
		const kwh = Number(ethers.formatUnits(m.amount, 18));
		const r = results[i];
		writeMatch(m.fromHouseholdId, m.toHouseholdId, kwh, r.status, stepDate, r.reason);
		if (!r.settled) return;

		sold.set(m.fromHouseholdId, (sold.get(m.fromHouseholdId) ?? 0) + kwh);
		bought.set(m.toHouseholdId, (bought.get(m.toHouseholdId) ?? 0) + kwh);
		writeEnergySettlement({
			from: m.fromHouseholdId,
			to: m.toHouseholdId,
			amountKwh: kwh,
			unitPrice: Number(m.price) / 1e6,
			payment: Number(ethers.formatUnits((m.amount * m.price) / (10n ** 6n), 18)),
			ts: stepDate,
			txHash: r.txHash ?? '',
		});
	});

	// 4. After processing the matches, we write residual points to InfluxDB for each household based on their remaining surplus or deficit after the matches have been settled.
	// For surplus households, we calculate the remaining surplus after accounting for the energy sold and write a residual point indicating the amount of energy exported and curtailed.
	// For deficit households, we calculate the remaining deficit after accounting for the energy bought and write a residual point indicating the amount of energy imported.
	// For neutral households, we write a residual point indicating that there is no import, export, or curtailment.
	// Neutral households are those that have neither surplus nor deficit energy, and their residual point reflects that they have no energy activity during the step.
	// which indicate that they used their own energy and did not participate in any P2P trading during the step.
	for (const s of surplus) {
		const left = Math.max(0, round6(s.amount - (sold.get(s.id) ?? 0)));
		const exp = Math.min(left, EXPORT_CAP_KWH);
		writeResidual(s.id, { import: 0, export: exp, curtail: round6(left - exp) }, stepDate);
	}
	for (const d of deficit) {
		const left = Math.max(0, round6(d.amount - (bought.get(d.id) ?? 0)));
		writeResidual(d.id, { import: left, export: 0, curtail: 0 }, stepDate);
	}
	for (const id of neutral) writeResidual(id, { import: 0, export: 0, curtail: 0 }, stepDate);

	await flushInflux();
	console.log(`[Engine] step=${stepDate.toISOString()} households=${nodes.length} surplus=${surplus.length} deficit=${deficit.length} matches=${matches.length} settled=${results.filter(r => r.settled).length}`);
}