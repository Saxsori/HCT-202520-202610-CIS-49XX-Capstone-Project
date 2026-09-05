const BASE_PRICE_PER_KWH = 0.25; // Base price per kWh in AED
const MIN_PRICE_PER_KWH = 0.005; // Minimum price per kWh in AED
const MAX_PRICE_PER_KWH = 0.5; // Maximum price per kWh in AED


export interface TradeMatch {
	from: string;
	to: string;
	amount: number;
	price: number;
}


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


export function simpleGreedyMatch(surplus: { id: string; amount: number }[], deficit: { id: string; amount: number }[]): TradeMatch[] {
    const totalSurplus = surplus.reduce((acc, curr) => acc + curr.amount, 0);
	const totalDeficit = deficit.reduce((acc, curr) => acc + curr.amount, 0);
	const clearingPrice = calculateClearingPrice(totalSurplus, totalDeficit);

	const matches: TradeMatch[] = [];
    let s = 0, d = 0;

	// clone the surplus and deficit arrays to avoid mutating the original data
	const surplusClone = surplus.map(s => ({ ...s }));
	const deficitClone = deficit.map(d => ({ ...d }));

    while (s < surplusClone.length && d < deficitClone.length) {
        const tradeAmount = Math.min(surplusClone[s].amount, deficitClone[d].amount);
		// We create a match object that indicates which household is supplying energy (from) and which household is consuming energy (to), 
		// along with the amount of energy being traded.
		// After recording the match, we update the remaining surplus and deficit amounts for the involved households. 
		// If a household's surplus or deficit is fully satisfied (i.e., reduced to zero), we move on to the next household in the respective list.
        matches.push({ 
			from: surplusClone[s].id,
			to: deficitClone[d].id,
			amount: tradeAmount,
			price: clearingPrice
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