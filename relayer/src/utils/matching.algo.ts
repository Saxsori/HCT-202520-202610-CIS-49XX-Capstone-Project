import { ethers } from 'ethers';
import { ResolvedMatch } from '../types/trade-match.types';
import { resolveHouseholdIdToAddress } from '../repositories/wallet.repository';
import { WalletUser } from '../types/admin.types';
import { calculateClearingPrice } from './pricing';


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
		// We create a match object that indicates which household is supplying energy (from) and which household is consuming energy (to), 
		// along with the amount of energy being traded.
		// After recording the match, we update the remaining surplus and deficit amounts for the involved households. 
		// If a household's surplus or deficit is fully satisfied (i.e., reduced to zero), we move on to the next household in the respective list.
        
		const fromAddress = ethers.getAddress((await resolveId(surplusClone[s].id)).wallet_address);
		const toAddress = ethers.getAddress((await resolveId(deficitClone[d].id)).wallet_address);

		console.log(`Matching ${tradeAmount} from ${surplusClone[s].id} to ${deficitClone[d].id} at price ${clearingPrice} amount=${tradeAmount}`);
		matches.push({
			from: fromAddress,
			to: toAddress,
			amount: ethers.parseUnits(tradeAmount.toFixed(6), 18),
			price:  BigInt(Math.round(clearingPrice * 1e6)),
			fromHouseholdId: surplusClone[s].id,
			toHouseholdId: deficitClone[d].id,
		});

        surplusClone[s].amount -= tradeAmount;
        deficitClone[d].amount -= tradeAmount;
        if (surplusClone[s].amount === 0) s++;
        if (deficitClone[d].amount === 0) d++;
    }
    
	return matches;
}
