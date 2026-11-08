import deployment from '../contracts/contract-address.json';
import { paymentContractReader, tokenContractReader } from '../repositories/blockchain.repository';
import { ResolvedMatch, TradeMatchWithAddress } from '../types/trade-match.types';
import { relayer } from '../repositories/relayer.repository';
import { revertReason } from '../utils/revert.decoder';
import {
	querySettlementTotals, querySettlementPage, querySettlementSeries,
	queryGridSeries, queryGridTotals, queryTopTraders,
} from '../repositories/settlement.repository';


export type SettleResult = { settled: boolean; status: 'settled' | 'failed' | 'dropped'; reason?: string; txHash?: string };


export async function settleMatches(matches: ResolvedMatch[]): Promise<SettleResult[]> {
	// results array will hold the settlement results for each match, initialized to "failed" with a reason of "not submitted".
	const results: SettleResult[] = matches.map(() => ({ settled: false, status: 'failed' as const, reason: 'not submitted' }));
	if (matches.length === 0) {
		console.log('[EnergyHub][Settlement] no settleable matches this round — skipping submission');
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
			console.warn(`[EnergyHub][Settlement] dropped ${matches[i].fromHouseholdId} -> ${matches[i].toHouseholdId}: ${r}`);
		} else submit.push(i);
	});
	if (submit.length === 0) return results;

	console.log(`[EnergyHub][Settlement] submitting ${submit.length} matches for settlement`);
	// Create an array of transfers to be submitted for settlement, containing the from and to addresses, amount, and price for each match.
	const transfers: TradeMatchWithAddress[] = submit.map(i => ({
			from: matches[i].from,
			to: matches[i].to,
			amount: matches[i].amount,
			price: matches[i].price,
		})
	);
    
	// 3. Submit the batch of matches for settlement on-chain using the settlement contract's settleBatch function.
	// The sendTx function is used to ensure that the transaction is sent in order and that nonce management is handled correctly.
	try {
		const resp = await relayer.settle(transfers);
		if (resp.outcomes.length !== submit.length) {
			console.error(`[EnergyHub][Settlement] ${resp.outcomes.length} outcomes for ${submit.length} transfers (tx ${resp.txHash}). Treating all as failed.`);
			submit.forEach(i => { results[i] = { settled: false, status: 'failed', reason: 'receipt mismatch', txHash: resp.txHash }; });
			return results;
		}
		submit.forEach((i, k) => {
			results[i] = resp.outcomes[k]
				? { settled: true, status: 'settled', txHash: resp.txHash }
				: { settled: false, status: 'failed', reason: 'MatchFailed on-chain', txHash: resp.txHash };
		});
	} catch (err: any) {
		const reason = revertReason(err);
		console.error(`[EnergyHub][Settlement] batch failed: ${reason}`);
		submit.forEach(i => { results[i] = { settled: false, status: 'failed', reason: reason }; });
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

		console.log(`[EnergyHub][PreValidation] Contract addresses: seller=${m.from}, buyer=${m.to}, token=${deployment.EnergyToken}, payment=${deployment.PaymentToken}, settlement=${settlementAddress}`);
		console.log(`[EnergyHub][PreValidation] Checking match ${m.fromHouseholdId} -> ${m.toHouseholdId}: \\n sellerEnergyBalance=${sellerEnergyBalance}, sellerEnergyAllowance=${sellerEnergyAllowance}, 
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
            console.warn(`[EnergyHub][PreValidation][WARNING] dropping match ${m.fromHouseholdId} -> ${m.toHouseholdId}: ${reasons.join(', ')}`);
            continue;
        }
		// If all checks pass, we update the cumulative energy and payment amounts used for the seller and buyer households in the current batch of matches.
		energyUsed.set(m.from.toString(), eUsed + m.amount);
		paymentUsed.set(m.to.toString(), pUsed + paymentAmount);
		out.push(null);
    }
    return out;
}

const round = (n: number, d = 3) => Number(n.toFixed(d));
const num = (v: unknown) => Number(v ?? 0);

// keep charts readable: ~24-48 points for a day, ~30 for a month, ~12 for a year
export function pickBucket(start: Date, stop: Date): '1h' | '1d' | '1mo' {
	const hours = (stop.getTime() - start.getTime()) / 36e5;
	if (hours <= 48) return '1h';
	if (hours <= 24 * 45) return '1d';
	return '1mo';
}

export interface SettlementsQuery {
	start: Date;
	stop: Date;
	household?: string;
	page: number;
	pageSize: number;
}

export async function getSettlementsOverview({ start, stop, household, page, pageSize }: SettlementsQuery) {
	const every = pickBucket(start, stop);

	// totals first: we need the count to clamp the page number
	const [all, sold, bought] = await Promise.all([
		querySettlementTotals(start, stop, household, 'any'),
		household ? querySettlementTotals(start, stop, household, 'seller') : null,
		household ? querySettlementTotals(start, stop, household, 'buyer') : null,
	]);

	const totalPages = Math.max(1, Math.ceil(all.count / pageSize));
	const safePage = Math.min(Math.max(1, page), totalPages);

	const [rows, series, gridSeries, grid, topSellers, topBuyers] = await Promise.all([
		querySettlementPage(start, stop, pageSize, (safePage - 1) * pageSize, household),
		querySettlementSeries(start, stop, every, household),
		queryGridSeries(start, stop, every, household),
		queryGridTotals(start, stop, household),
		household ? [] : queryTopTraders(start, stop, 'from'),
		household ? [] : queryTopTraders(start, stop, 'to'),
	]);

	// share of the energy households had to source that was matched P2P instead of imported from the grid
	const p2pBought = household ? (bought?.amount ?? 0) : all.amount;
	const need = p2pBought + grid.import;

	return {
		bucket: every,
		summary: {
			transactions: all.count,
			energyKwh: round(all.amount),
			valueSettled: round(all.payment, 4),
			avgPrice: all.amount > 0 ? round(all.payment / all.amount, 4) : 0,
			largestTradeKwh: round(all.maxAmount),
			household: household && sold && bought ? {
				soldKwh: round(sold.amount),
				boughtKwh: round(bought.amount),
				earned: round(sold.payment, 4),
				spent: round(bought.payment, 4),
				net: round(sold.payment - bought.payment, 4),
				soldCount: sold.count,
				boughtCount: bought.count,
			} : null,
		},
		grid: {
			importKwh: round(grid.import),
			exportKwh: round(grid.export),
			curtailKwh: round(grid.curtail),
			localSharePct: need > 0 ? round((p2pBought / need) * 100, 1) : 0,
		},
		topSellers: topSellers.map(t => ({ ...t, kwh: round(t.kwh) })),
		topBuyers: topBuyers.map(t => ({ ...t, kwh: round(t.kwh) })),
		series: series.map(r => {
			const s = num(r.sold), b = num(r.bought);
			return { time: r._time, energyKwh: round(household ? s + b : num(r.all)), soldKwh: round(s), boughtKwh: round(b) };
		}),
		gridSeries: gridSeries.map(r => ({
			time: r._time, importKwh: round(num(r.import)), exportKwh: round(num(r.export)), curtailKwh: round(num(r.curtail)),
		})),
		transactions: {
			page: safePage,
			pageSize,
			total: all.count,
			totalPages,
			items: rows.map((r: any) => ({
				time: r._time,
				seller: r.from,
				buyer: r.to,
				amountKwh: round(num(r.amount)),
				unitPrice: round(num(r.price), 4),
				payment: round(num(r.payment), 4),
				txHash: r.tx ?? null,
			})),
		},
	};
}
