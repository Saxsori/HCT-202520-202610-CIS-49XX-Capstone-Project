
const BASE_PRICE_PER_KWH = 0.25; // Base price per kWh in AED
const MIN_PRICE_PER_KWH = 0.005; // Minimum price per kWh in AED
const MAX_PRICE_PER_KWH = 0.5;   // Maximum price per kWh in AED

// Calculate the dynamic price based on community supply and demand
export function calculateClearingPrice(
  totalSurplus: number,
  totalDeficit: number
): number {
  if (totalSurplus <= 0 || totalDeficit <= 0) {
    return BASE_PRICE_PER_KWH;
  }

  const priceAdjustmentFactor = totalDeficit / totalSurplus;
  const dynamicPrice = BASE_PRICE_PER_KWH * priceAdjustmentFactor;

  return Math.max(
    MIN_PRICE_PER_KWH,
    Math.min(MAX_PRICE_PER_KWH, dynamicPrice)
  );
}

// Calculate the amount each household pays the community
export function calculateFinalPrice(
  dynamicPrice: number,
  netPower: number,
  durationHours: number = 1
): number {
  const energyAmount = Math.abs(netPower) * durationHours;

  return dynamicPrice * energyAmount;
}

// Format the price for display
export function formatPrice(price: number | null | undefined): string {
  return price == null || !Number.isFinite(price)
    ? '—'
    : price.toFixed(3) + ' AED';
}

// Export pricing constants
export const PRICE_CONSTANTS = {
  BASE_PRICE_PER_KWH,
  MIN_PRICE_PER_KWH,
  MAX_PRICE_PER_KWH
};
