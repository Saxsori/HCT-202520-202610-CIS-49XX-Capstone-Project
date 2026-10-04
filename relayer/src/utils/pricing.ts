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

export const PRICE_CONSTANTS = {
	BASE_PRICE_PER_KWH,
	MIN_PRICE_PER_KWH,
	MAX_PRICE_PER_KWH
};
