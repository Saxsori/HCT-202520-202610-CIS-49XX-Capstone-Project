import { ethers } from 'ethers';
import deployment from '../contracts/contract-address.json';
import { encodeTransfers } from '../utils/commitment';
import { paymentContractReader, tokenContractReader, settlementContractWritter, sendTx } from '../repositories/blockchain.repository';
import { ResolvedMatch, TradeMatchWithAddress } from '../types/trade-match.types';
import { AddressLike } from 'ethers';


export type SettleResult = { settled: boolean; status: 'settled' | 'failed' | 'dropped'; reason?: string; txHash?: string };


export async function settleMatches(matches: ResolvedMatch[]): Promise<SettleResult[]> {
	// results array will hold the settlement results for each match, initialized to "failed" with a reason of "not submitted".
	const results: SettleResult[] = matches.map(() => ({ settled: false, status: 'failed' as const, reason: 'not submitted' }));
	if (matches.length === 0) {
		console.log('[Settlement] no settleable matches this round — skipping submission');
		return results;
	}
	// 1. Pre-validate matches to ensure that each match can be settled on-chain (sufficient balances and allowances)
	// returns an array of reasons for each match, where null means the match is valid and can be submitted for settlement.
	const reasons = await preValidate(matches);
	const submit: number[] = [];
	// Iterate over the pre-validation results and determine which matches can be submitted for settlement.
	reasons.forEach((r, i) => {
		if (r) {
			results[i] = { settled: false, status: 'dropped', reason: r };
			console.warn(`[Settlement] dropped ${matches[i].fromHouseholdId} -> ${matches[i].toHouseholdId}: ${r}`);
		} else submit.push(i);
	});
	if (submit.length === 0) return results;

	console.log(`[Settlement] submitting ${submit.length} matches for settlement`);
	// Create an array of transfers to be submitted for settlement, containing the from and to addresses, amount, and price for each match.
	const transfers: TradeMatchWithAddress[] = submit.map(i => ({
			from: matches[i].from,
			to: matches[i].to,
			amount: matches[i].amount,
			price: matches[i].price,
		})
	);
	// 2. Compute the correct batchHash using keccak256(abi.encode(transfers))
	// The batch hash is computed by first encoding the transfers using the encodeTransfers function, which formats the data according to the expected structure for the smart contract.
	// Then, we compute the keccak256 hash of the encoded data using ethers.keccak256, which gives us a unique identifier for this batch of matches.
	// This hash can be used for on-chain verification to ensure that the batch of matches we are submitting is consistent and has not been tampered with.
	const encoded = encodeTransfers(transfers);
	const batchHash  = ethers.keccak256(encoded);
	console.log(`[Settlement] Computed keccak256 hash: ${batchHash }`);
    
	// 3. Submit the batch of matches for settlement on-chain using the settlement contract's settleBatch function.
	// The sendTx function is used to ensure that the transaction is sent in order and that nonce management is handled correctly.
    try {
		const receipt = await sendTx(async () => {
			const t = await settlementContractWritter.settleBatch(transfers, batchHash);
			return await t.wait();
		});
        console.log(`[Settlement] Transaction sent: ${receipt.transactionHash}`);
        if (!receipt) throw new Error('no receipt');
        console.log(`[Settlement] Transaction confirmed in block ${receipt.blockNumber}`);

		// 4. Parse the transaction receipt to determine the outcome of each match settlement.
		// The transaction receipt contains logs that indicate whether each match was settled successfully or failed.
		// We iterate over the logs and check for events emitted by the settlement contract, specifically looking for "MatchSettled" and "MatchFailed" events.
		// For each match, we record whether it was settled successfully or failed, and update the results array accordingly.
		const outcomes: boolean[] = [];
		for (const log of receipt.logs) {
			if (log.address.toLowerCase() !== deployment.EnergySettlement.toLowerCase()) continue;
			let parsed;
			try { parsed = settlementContractWritter.interface.parseLog(log); } catch { continue; }
			if (parsed?.name === 'MatchSettled') outcomes.push(true);
			else if (parsed?.name === 'MatchFailed') outcomes.push(false);
		}

		// 5. Check if the number of outcomes matches the number of submitted matches. If there is a mismatch, we treat all matches as failed and log an error.
		// This can happen if the transaction receipt does not contain the expected number of events, which may indicate an issue with the contract or the transaction itself.
		if (outcomes.length !== submit.length) {
			console.error(`[Settlement] receipt has ${outcomes.length} outcomes for ${submit.length} transfers (tx ${receipt.hash}). Treating all as failed.`);
			submit.forEach(i => { results[i] = { settled: false, status: 'failed', reason: 'receipt mismatch', txHash: receipt.hash }; });
			return results;
		}

		// 6. for each match, record whether it was settled successfully or failed, and update the results array accordingly.
		// We use the submit array to map the outcomes back to the original matches, ensuring that we correctly associate each outcome with the corresponding match.
		submit.forEach((i, k) => {
			results[i] = outcomes[k]
				? { settled: true, status: 'settled', txHash: receipt.hash }
				: { settled: false, status: 'failed', reason: 'MatchFailed on-chain', txHash: receipt.hash };
		});
		console.log(`[Settlement] tx ${receipt.hash}: ${outcomes.filter(Boolean).length}/${submit.length} settled`);
    } catch (error: any) {
		// If the transaction fails, we catch the error and log it. We also update the results array to indicate that all submitted matches failed due to the transaction error.
        console.error('[Settlement] batch failed:', error.shortMessage ?? error.message);
		submit.forEach(i => { results[i] = { settled: false, status: 'failed', reason: error.shortMessage ?? error.message }; });
    }
	return results;
}


// Pre-validate matches to ensure that each match can be settled on-chain (sufficient balances and allowances)
export async function preValidate(matches: ResolvedMatch[]): Promise<(string | null)[]> {
    const settlementAddress = deployment.EnergySettlement;
	const energyUsed = new Map<string, bigint>();
	const paymentUsed = new Map<string, bigint>();
    const out: (string | null)[] = [];

    for (const m of matches) {
		// Calculate the required payment amount for the match based on the amount of energy being traded and the price per unit of energy.
		// The payment amount is calculated as (amount * price) / (10^6) to account for the fact that the price is represented in micro-units (1e-6).
		const paymentAmount = (m.amount * m.price) / (10n ** 6n);
        const [
            sellerEnergyBalance,
            sellerEnergyAllowance,
            buyerPaymentBalance,
            buyerPaymentAllowance,
        ] = await Promise.all([
            tokenContractReader.balanceOf(m.from),
            tokenContractReader.allowance(m.from, settlementAddress),
            paymentContractReader.balanceOf(m.to),
            paymentContractReader.allowance(m.to, settlementAddress),
        ]);
		// this is used to track the cumulative energy and payment amounts used for each household in the current batch of matches,
		// ensuring that we do not exceed their balances or allowances when processing multiple matches.
		const eUsed = energyUsed.get(m.from.toString()) ?? 0n;
		const pUsed = paymentUsed.get(m.to.toString()) ?? 0n;

		console.log(`[PreValidation] Contract addresses: seller=${m.from}, buyer=${m.to}, token=${deployment.EnergyToken}, payment=${deployment.PaymentToken}, settlement=${settlementAddress}`);
		console.log(`[PreValidation] Checking match ${m.fromHouseholdId} -> ${m.toHouseholdId}: \\n sellerEnergyBalance=${sellerEnergyBalance}, sellerEnergyAllowance=${sellerEnergyAllowance}, 
			\\n buyerPaymentBalance=${buyerPaymentBalance}, buyerPaymentAllowance=${buyerPaymentAllowance}, 
			\\n requiredPaymentAmount=${paymentAmount},and it is sufficient for the match? 
			${sellerEnergyBalance >= eUsed + m.amount && sellerEnergyAllowance >= eUsed + m.amount && buyerPaymentBalance >= pUsed + paymentAmount && buyerPaymentAllowance >= pUsed + paymentAmount}`);
        
		const reasons: string[] = [];
		// Check if the seller has sufficient energy balance and allowance, and if the buyer has sufficient payment balance and allowance for the match.
		// eUsed and pUsed are used to track the cumulative energy and payment amounts used for each household in the current batch of matches, 
		// ensuring that we do not exceed their balances or allowances when processing multiple matches.
        if (sellerEnergyBalance < eUsed + m.amount) reasons.push(`seller ${m.from} insufficient energy balance - balance: ${sellerEnergyBalance} < amount: ${m.amount}`);
        if (sellerEnergyAllowance < eUsed + m.amount) reasons.push(`seller ${m.from} insufficient energy allowance - allowance: ${sellerEnergyAllowance} < amount: ${m.amount}`);
        if (buyerPaymentBalance < pUsed + paymentAmount) reasons.push(`buyer ${m.to} insufficient payment balance - balance: ${buyerPaymentBalance} < amount: ${paymentAmount}`);
        if (buyerPaymentAllowance < pUsed + paymentAmount) reasons.push(`buyer ${m.to} insufficient payment allowance - allowance: ${buyerPaymentAllowance} < amount: ${paymentAmount}`);

        if (reasons.length) {
			out.push(reasons.join('; '));
            console.warn(`[PreValidation] [WARNING] dropping match ${m.fromHouseholdId} -> ${m.toHouseholdId}: ${reasons.join(', ')}`);
            continue;
        }
		// If all checks pass, we update the cumulative energy and payment amounts used for the seller and buyer households in the current batch of matches.
		energyUsed.set(m.from.toString(), eUsed + m.amount);
		paymentUsed.set(m.to.toString(), pUsed + paymentAmount);
		out.push(null);
    }
    return out;
}
