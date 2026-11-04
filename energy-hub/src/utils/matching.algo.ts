import { ethers } from 'ethers';
import { ResolvedMatch } from '../types/trade-match.types';
import { resolveHouseholdIdToAddress } from '../repositories/wallet.repository';
import { WalletUser } from '../types/admin.types';
import { calculateClearingPrice } from './pricing';


// EPS is a small number used to avoid floating-point precision issues when comparing numbers. 
// It represents the smallest difference that is considered significant in our calculations. 
// In this context, it is used to ensure that we do not encounter issues with floating-point arithmetic when calculating trade amounts and prices.
const EPS = 5e-7; // amounts are in kWh, so 5e-7 kWh is 0.0005 Wh, which is a very small amount and should be sufficient to avoid floating-point precision issues.


export async function simpleGreedyMatch(
	surplus: { id: string; amount: number }[],
	deficit: { id: string; amount: number }[],
	resolveId: (id: string) => Promise<WalletUser> = resolveHouseholdIdToAddress
): Promise<ResolvedMatch[]> {
	// Calculate total surplus and total deficit to determine the clearing price
	// totalSurplus is the sum of all surplus amounts, and totalDeficit is the sum of all deficit amounts.
    const totalSurplus = surplus.reduce((acc, curr) => acc + curr.amount, 0);
	const totalDeficit = deficit.reduce((acc, curr) => acc + curr.amount, 0);
	const clearingPrice = calculateClearingPrice(totalSurplus, totalDeficit);

	const matches: ResolvedMatch[] = [];
    let s = 0, d = 0;

	// clone the surplus and deficit arrays to avoid mutating the original data
	const surplusClone = surplus.map(s => ({ ...s }));
	const deficitClone = deficit.map(d => ({ ...d }));

    while (s < surplusClone.length && d < deficitClone.length) {
		// Determine the amount to trade between the current surplus and deficit households
		// The trade amount is the minimum of the available surplus and the required deficit.
        const tradeAmount = Math.min(surplusClone[s].amount, deficitClone[d].amount);

		// If the trade amount is significant (greater than EPS), we proceed to create a match.
		// cuz if the trade amount is too small, it may not be worth processing due to floating-point precision issues or transaction costs.
		// so we skip creating a match for very small trade amounts but later, when the amounts are aggregated, they will be processed in a subsequent step.
		if (Math.abs(tradeAmount) >= EPS) {
			const fromAddress = ethers.getAddress((await resolveId(surplusClone[s].id)).wallet_address);
			const toAddress = ethers.getAddress((await resolveId(deficitClone[d].id)).wallet_address);

			console.log(`[EnergyHub][SimpleGreedyMatch] Matching ${tradeAmount} from ${surplusClone[s].id} to ${deficitClone[d].id} at price ${clearingPrice} amount=${tradeAmount}`);
			matches.push({
				from: fromAddress,
				to: toAddress,
				amount: ethers.parseUnits(tradeAmount.toFixed(6), 18),
				price:  BigInt(Math.round(clearingPrice * 1e6)),
				fromHouseholdId: surplusClone[s].id,
				toHouseholdId: deficitClone[d].id,
			});
		}

        surplusClone[s].amount -= tradeAmount;
        deficitClone[d].amount -= tradeAmount;
        if (surplusClone[s].amount <= EPS) s++;
        if (deficitClone[d].amount <= EPS) d++;
    }

	return matches;
}
