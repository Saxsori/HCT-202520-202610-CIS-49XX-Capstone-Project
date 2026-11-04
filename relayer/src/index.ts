import express from 'express';
import { ethers } from 'ethers';
import { mintAttestationWritter, settlementWritter, tokenInterface, settlementAddress, sendTx, revertReason, provider } from './chain';
import { encodeTransfers } from './commitment';



const app = express();
app.use(express.json({ limit: '2mb' }));



// internal network only, plus a shared token so nothing else can ask for transactions
app.use((req, res, next) => {
	if (req.path === '/health') return next();
	if (req.header('x-relayer-token') !== process.env.RELAYER_API_TOKEN) return res.status(401).json({ error: 'unauthorized' });
	next();
});


app.get('/health', async (_req, res) => {
	try {
		await Promise.race([
			provider.getBlockNumber(),
			new Promise((_, rej) => setTimeout(() => rej(new Error('rpc timeout')), 2000)),
		]);
		res.json({ ok: true });
	} catch { res.status(503).json({ ok: false }); }
});


// Submit a claim to the attestor contract. 
// The attestor will verify the claim and emit an event if valid.
// The relayer will then execute the claim to mint tokens.
app.post('/claims/submit', async (req, res) => {
	console.log(`[Relayer] submitting claim ${req.body.claimId} for ${req.body.household} of ${req.body.amountKwh} kWh`);
	try {
		const { claimId, household, amountKwh } = req.body;
		const amount = ethers.parseUnits(String(amountKwh), 18);
		// This encodes the mint function call for the token contract
		const data = tokenInterface.encodeFunctionData('mint', [household, amount]);
		const receipt = await sendTx(() => mintAttestationWritter.submitClaim(claimId, household, amount, data));
		console.log(`[Relayer] submitted claim ${claimId} for ${household} of ${amountKwh} kWh, tx ${receipt?.hash}`);
		res.json({ ok: true, txHash: receipt?.hash });
	} catch (e: any) {
		res.status(500).json({ ok: false, error: revertReason(e) });
	}
});


// Execute a claim that has been verified by the attestor contract.
// This will mint tokens to the household.
app.post('/claims/execute', async (req, res) => {
	console.log(`[Relayer] executing claim ${req.body.claimId}`);
	try {
		const receipt = await sendTx(() => mintAttestationWritter.executeClaim(req.body.claimId));
		console.log(`[Relayer] executed claim ${req.body.claimId}, tx ${receipt?.hash}`);
		res.json({ ok: true, txHash: receipt?.hash });
	} catch (e: any) {
		res.status(500).json({ ok: false, error: revertReason(e) });
	}
});


// Settle a batch of transfers.
// This will call the settlement contract to settle the transfers and emit events for each transfer.
app.post('/settle', async (req, res) => {
	console.log(`[Relayer] settling batch of ${req.body.transfers.length} transfers`);
	try {
		const transfers = req.body.transfers.map((t: any) => ({
			from: t.from, to: t.to, amount: BigInt(t.amount), price: BigInt(t.price),
		}));
		const batchHash = ethers.keccak256(encodeTransfers(transfers));
		const receipt = await sendTx(() => settlementWritter.settleBatch(transfers, batchHash));
		if (!receipt) throw new Error('no receipt');

		// one MatchSettled or MatchFailed per transfer, in order
		const outcomes: boolean[] = [];
		for (const log of receipt.logs) {
			if (log.address.toLowerCase() !== settlementAddress.toLowerCase()) continue;
			let parsed;
			try { 
				parsed = settlementWritter.interface.parseLog(log); 
			} catch { continue; }
			if (parsed?.name === 'MatchSettled') outcomes.push(true);
			else if (parsed?.name === 'MatchFailed') outcomes.push(false);
		}
		console.log(`[Relayer] settled batch of ${req.body.transfers.length} transfers, tx ${receipt.hash}, outcomes: ${outcomes}`);
		// console.log(`[Relayer] logs =`, receipt.logs.map(l => ({ addr: l.address, topic: l.topics[0] })));
		// console.log(`[Relayer] expected =`, settlementWritter.interface.getEvent('MatchSettled')!.topicHash, settlementWritter.interface.getEvent('MatchFailed')!.topicHash);
		res.json({ ok: true, txHash: receipt.hash, outcomes });
	} catch (e: any) {
		res.status(500).json({ ok: false, error: revertReason(e) });
	}
});


// Start the server
app.listen(Number(process.env.RELAYER_PORT ?? 4000), () => console.log('[Relayer] listening'));