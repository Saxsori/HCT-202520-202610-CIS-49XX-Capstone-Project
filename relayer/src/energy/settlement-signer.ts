import { ethers } from 'ethers';
import deployment from '../contracts/contract-address.json';
import { encodeTransfers } from './commitment-algo';
import { paymentContractReader, tokenContractReader, settlementContractWritter, provider } from './claim-utils';
import { ResolvedMatch, TradeMatchWithAddress } from '../types/trade-match.types';
import { redisClient } from '..';



export async function submitBatchForSettlement(matches: ResolvedMatch[], matchesHash?: string) {
    // 1. Prepare transfer objects using household IDs directly (no address mapping yet)
	// The transfers array is constructed by mapping over the matches and creating an object for each match that includes the from household ID, to household ID, and the amount of energy being transferred.
	// The amount is converted to a BigInt using ethers.parseUnits, which allows us to handle large numbers and ensure that the amount is represented in the correct format for on-chain transactions (e.g., with 18 decimals).
	
	const settleable = await filterSettleableMatches(matches);

	if (settleable.length === 0) {
        console.log('[Settlement] no settleable matches this round — skipping submission');
        return;
    }

    if (settleable.length < matches.length) {
        console.log(`[Settlement] ${matches.length - settleable.length} match(es) dropped in pre-validation`);
    }

	const transfers: TradeMatchWithAddress[] = settleable.map(m => ({
		from: m.from,
		to: m.to,
		amount: m.amount,
		price: m.price
	}));

	// 2. Compute the correct batchHash using keccak256(abi.encode(transfers))
	// The batch hash is computed by first encoding the transfers using the encodeTransfers function, which formats the data according to the expected structure for the smart contract.
	// Then, we compute the keccak256 hash of the encoded data using ethers.keccak256, which gives us a unique identifier for this batch of matches.
	// This hash can be used for on-chain verification to ensure that the batch of matches we are submitting is consistent and has not been tampered with.
	const encoded = encodeTransfers(transfers);
	const correctHash = ethers.keccak256(encoded);
	console.log(`[Settlement] Computed keccak256 hash: ${correctHash}`);
    
	// If a hash was provided from outside, check it matches (optional)
	if (matchesHash && matchesHash !== correctHash.slice(2)) {
		console.log('[Settlement] Provided hash does NOT match computed hash!');
	}

	// 3. Send the batch and its hash to the settlement module
	// The submitBatchForSettlement function is responsible for sending the batch of matches to the settlement module, which will handle the on-chain settlement process.
	// We call the settleBatch function on the contract, passing in the encoded transfers and the computed hash.
	// The transaction is sent using the wallet connected to our provider, and we wait for the transaction to be confirmed on the blockchain before proceeding.

    try {
    	const tx = await settlementContractWritter.settleBatch(transfers, correctHash);
        console.log(`[Settlement] Transaction sent: ${tx.hash}`);
        
        const receipt = await tx.wait();
        console.log(`[Settlement] Transaction confirmed in block ${receipt.blockNumber}`);
        
		for (const log of receipt.logs) {
			try {
				const parsed = settlementContractWritter.interface.parseLog(log);
				if (parsed?.name === 'MatchSettled') {
					console.log(`[Settlement] settled: ${parsed.args.from} -> ${parsed.args.to}, ${parsed.args.amount} @ payment ${parsed.args.payment}`);
				} else if (parsed?.name === 'MatchFailed') {
					console.warn(`[Settlement] failed: ${parsed.args.from} -> ${parsed.args.to}, reason: ${parsed.args.reason}`);
				}
			} catch {
				/* not a log from this contract's ABI */
			}
		}

        // TODO: After implementing address mapping, uncomment and use:
        // const batchId = receipt.events?.find(e => e.event === 'BatchSettled')?.args?.batchId;
        // await logSettledBatch(batchId, matchesHash, matches, tx.hash);

    } catch (error) {
        console.error('[Settlement] Failed:', error);
    }
}

// TODO: Implement householdId -> ethereum address mapping
// async function resolveIdToAddress(householdId: string): Promise<string> {
//     // Example: look up from a database or mapping contract
//     return address;
// }

// TODO: Store settled batches in your own DB
// async function logSettledBatch(batchId: number, hash: string, matches: any[], txHash: string) {
//     // Store batchId, matches, txHash, etc.
// }


export async function filterSettleableMatches(
    matches: ResolvedMatch[]
): Promise<ResolvedMatch[]> {
    const settlementAddress = deployment.EnergySettlement;

    const valid: ResolvedMatch[] = [];

    for (const m of matches) {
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
		// print contract addresses
		console.log(`[PreValidation] Contract addresses: seller=${m.from}, buyer=${m.to}, token=${deployment.EnergyToken}, payment=${deployment.PaymentToken}, settlement=${settlementAddress}`);
		console.log(`[PreValidation] Settlement addresses: seller=${m.from}, buyer=${m.to}, settlement=${settlementAddress}`);
		console.log(`[PreValidation] Checking match ${m.fromHouseholdId} -> ${m.toHouseholdId}: sellerEnergyBalance=${sellerEnergyBalance}, sellerEnergyAllowance=${sellerEnergyAllowance}, buyerPaymentBalance=${buyerPaymentBalance}, buyerPaymentAllowance=${buyerPaymentAllowance}, requiredPaymentAmount=${paymentAmount}`);
        const reasons: string[] = [];
        if (sellerEnergyBalance < m.amount) reasons.push(`seller ${m.from} insufficient energy balance - balance: ${sellerEnergyBalance} < amount: ${m.amount}`);
        if (sellerEnergyAllowance < m.amount) reasons.push(`seller ${m.from} insufficient energy allowance - allowance: ${sellerEnergyAllowance} < amount: ${m.amount}`);
        if (buyerPaymentBalance < paymentAmount) reasons.push(`buyer ${m.to} insufficient payment balance - balance: ${buyerPaymentBalance} < amount: ${paymentAmount}`);
        if (buyerPaymentAllowance < paymentAmount) reasons.push(`buyer ${m.to} insufficient payment allowance - allowance: ${buyerPaymentAllowance} < amount: ${paymentAmount}`);

        if (reasons.length > 0) {
			// await redisClient.rPush('energy:dropped:matches', JSON.stringify({
			// 	from: m.fromHouseholdId, to: m.toHouseholdId, amount: m.amount.toString(), reasons, timestamp: Date.now()
			// }));
            console.warn(
                `[PreValidation] dropping match ${m.fromHouseholdId} -> ${m.toHouseholdId}: ${reasons.join(', ')}`
            );
            continue;
        }

        valid.push(m);
    }

    return valid;
}
