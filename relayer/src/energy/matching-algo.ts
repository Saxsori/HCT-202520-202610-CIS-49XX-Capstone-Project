import { ethers } from 'ethers';
import { ResolvedMatch, TradeMatch } from '../types/trade-match.types';
import { resolveHouseholdIdToAddress } from './claim-utils';
import { WalletUser } from '../types/admin.types';


const BASE_PRICE_PER_KWH = 0.25; // Base price per kWh in AED
const MIN_PRICE_PER_KWH = 0.005; // Minimum price per kWh in AED
const MAX_PRICE_PER_KWH = 0.5; // Maximum price per kWh in AED


export function calculateClearingPrice(totalSurplus: number, totalDeficit: number): number {
	/// No possible trades, return base price
	if (totalSurplus === 0 || totalDeficit === 0) {
		return BASE_PRICE_PER_KWH;
	}

	// Calculate the price adjustment factor based on the ratio of total deficit to total surplus
	// This means that if there is more deficit than surplus, the price will increase, and vice versa.
	// The price adjustment factor is calculated as the ratio of total deficit to total surplus.
	// The dynamic price is then calculated by multiplying the base price by this adjustment factor.
	const priceAdjustmentFactor = totalDeficit / totalSurplus;
	let dynamicPrice = BASE_PRICE_PER_KWH * priceAdjustmentFactor;

	// Ensure the price is within the defined bounds
	dynamicPrice = Math.max(MIN_PRICE_PER_KWH, Math.min(MAX_PRICE_PER_KWH, dynamicPrice));

	return dynamicPrice;
}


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


export const PRICE_CONSTANTS = {
	BASE_PRICE_PER_KWH,
	MIN_PRICE_PER_KWH,
	MAX_PRICE_PER_KWH
};