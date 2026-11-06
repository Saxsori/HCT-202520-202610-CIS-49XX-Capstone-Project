import { ethers } from 'ethers';
import { simpleGreedyMatch } from "../utils/matching.algo"
import { PRICE_CONSTANTS, calculateClearingPrice } from "../utils/pricing";
import { encodeTransfers } from "../utils/commitment";
import { resolveHouseholdIdToAddress } from "../repositories/wallet.repository";


jest.mock('../repositories/wallet.repository', () => ({
	resolveHouseholdIdToAddress: jest.fn(),
}));

const mockResolve = resolveHouseholdIdToAddress as jest.MockedFunction<typeof resolveHouseholdIdToAddress>;

const wei = (kwh: number) => ethers.parseUnits(kwh.toFixed(6), 18);

beforeEach(() => {
	mockResolve.mockReset();
	mockResolve.mockImplementation(async (householdId: string) => {
		const addresses: Record<string, string> = {
			A: '0x1111111111111111111111111111111111111111',
			B: '0x2222222222222222222222222222222222222222',
			C: '0x3333333333333333333333333333333333333333',
			D: '0x4444444444444444444444444444444444444444',
		};
		return { wallet_address: addresses[householdId] } as any;
	});
});

// Tests for the simpleGreedyMatch function
describe('simpleGreedyMatch', () => {

	test('no nodes → no matches', async () => {
		expect(await simpleGreedyMatch([], [])).toEqual([]);
	});

	test('only surplus, no deficit → no matches', async () => {
		expect(await simpleGreedyMatch([{ id: 'A', amount: 10 }], [])).toEqual([]);
	});

	test('only deficit, no surplus → no matches', async () => {
		expect(await simpleGreedyMatch([], [{ id: 'B', amount: 5 }])).toEqual([]);
	});

	test('exact 1:1 match', async () => {
		const result = await simpleGreedyMatch(
			[{ id: 'A', amount: 10 }],
			[{ id: 'B', amount: 10 }]
		);
		expect(result).toEqual([{
			from: '0x1111111111111111111111111111111111111111',
			to: '0x2222222222222222222222222222222222222222',
			amount: wei(10),
			price: BigInt(Math.round(PRICE_CONSTANTS.BASE_PRICE_PER_KWH * 1e6)),
			fromHouseholdId: 'A',
			toHouseholdId: 'B',
		}]);
	});

	test('surplus larger than deficit → partial use of surplus', async () => {
		const result = await simpleGreedyMatch(
			[{ id: 'A', amount: 15 }],
			[{ id: 'B', amount: 5 }]
		);
		const expectedPrice = calculateClearingPrice(15, 5);
		expect(result).toEqual([{
			from: '0x1111111111111111111111111111111111111111',
			to: '0x2222222222222222222222222222222222222222',
			amount: wei(5),
			price: BigInt(Math.round(expectedPrice * 1e6)),
			fromHouseholdId: 'A',
			toHouseholdId: 'B',
		}]);
	});

	test('deficit larger than surplus → partial fill of deficit', async () => {
		const result = await simpleGreedyMatch(
			[{ id: 'A', amount: 5 }],
			[{ id: 'B', amount: 15 }]
		);
		const expectedPrice = calculateClearingPrice(5, 15);
		expect(result).toEqual([{
			from: '0x1111111111111111111111111111111111111111',
			to: '0x2222222222222222222222222222222222222222',
			amount: wei(5),
			price: BigInt(Math.round(expectedPrice * 1e6)),
			fromHouseholdId: 'A',
			toHouseholdId: 'B',
		}]);
	});

	test('one surplus serves multiple deficits', async () => {
		const result = await simpleGreedyMatch(
			[{ id: 'A', amount: 10 }],
			[{ id: 'B', amount: 3 }, { id: 'C', amount: 7 }]
		);
		expect(result).toEqual([
			{
				from: '0x1111111111111111111111111111111111111111',
				to: '0x2222222222222222222222222222222222222222',
				amount: wei(3),
				price: BigInt(Math.round(PRICE_CONSTANTS.BASE_PRICE_PER_KWH * 1e6)),
				fromHouseholdId: 'A',
				toHouseholdId: 'B',
			},
			{
				from: '0x1111111111111111111111111111111111111111',
				to: '0x3333333333333333333333333333333333333333',
				amount: wei(7),
				price: BigInt(Math.round(PRICE_CONSTANTS.BASE_PRICE_PER_KWH * 1e6)),
				fromHouseholdId: 'A',
				toHouseholdId: 'C',
			}
		]);
	});

	test('multiple surpluses serve one deficit', async () => {
		const result = await simpleGreedyMatch(
			[{ id: 'A', amount: 4 }, { id: 'B', amount: 6 }],
			[{ id: 'C', amount: 10 }]
		);
		expect(result).toEqual([
			{
				from: '0x1111111111111111111111111111111111111111',
				to: '0x3333333333333333333333333333333333333333',
				amount: wei(4),
				price: BigInt(Math.round(PRICE_CONSTANTS.BASE_PRICE_PER_KWH * 1e6)),
				fromHouseholdId: 'A',
				toHouseholdId: 'C',
			},
			{
				from: '0x2222222222222222222222222222222222222222',
				to: '0x3333333333333333333333333333333333333333',
				amount: wei(6),
				price: BigInt(Math.round(PRICE_CONSTANTS.BASE_PRICE_PER_KWH * 1e6)),
				fromHouseholdId: 'B',
				toHouseholdId: 'C',
			},
		]);
	});

	test('total amounts match correctly across multiple nodes', async () => {
		const result = await simpleGreedyMatch(
			[{ id: 'A', amount: 6 }, { id: 'B', amount: 4 }],
			[{ id: 'C', amount: 3 }, { id: 'D', amount: 7 }]
		);
		// min(total surplus, total deficit)
		const totalTraded = result.reduce((sum, m) => sum + m.amount, BigInt(0))
		expect(totalTraded).toBe(wei(10)); // 6 + 4 = 10, 3 + 7 = 10, so total traded should be 10 kWh
	});

	test('does not mutate input arrays', async () => {
		const surplus = [{ id: 'A', amount: 10 }];
		const deficit = [{ id: 'B', amount: 5 }];
		await simpleGreedyMatch(surplus, deficit);

		expect(surplus[0].amount).toEqual(10);
		expect(deficit[0].amount).toEqual(5);
	});

	test('every match in a round shares the same clearing price', async () => {
		// means that the price is calculated once per round, not per individual match
		// This is important for fairness and consistency in the market, ensuring that all trades in a given matching round are executed at the same price.
		// The clearing price is determined by the overall supply and demand in the market, 
		// and it should be applied uniformly to all trades that occur in that round or batch of matches.
		const result = await simpleGreedyMatch(
			[{ id: 'A', amount: 10 }, { id: 'B', amount: 5 }],
			[{ id: 'C', amount: 8 }, { id: 'D', amount: 7 }]
		);
		const prices = result.map(m => m.price);
		const uniquePrices = new Set(prices);
		expect(uniquePrices.size).toBe(1);
	});

});


// Test for the encodeTransfers function and its hash output
describe('encodeTransfers hash determinism', () => {

	const sampleTransfers = [
		{ 
			from: '0x1111111111111111111111111111111111111111',
			to: '0x3333333333333333333333333333333333333333',
			amount: wei(5),
			price: BigInt(10) 
		},
		{ 
			from: '0x2222222222222222222222222222222222222222',
			to: '0x4444444444444444444444444444444444444444',
			amount: wei(3),
			price: BigInt(12) 
		},
	];

	test('same input always produces same hash', () => {
		const hash1 = ethers.keccak256(encodeTransfers(sampleTransfers));
		const hash2 = ethers.keccak256(encodeTransfers(sampleTransfers));
		expect(hash1).toBe(hash2);
	});

	test('different amounts produce different hashes', () => {
		const modified = [{ from: '0x1111111111111111111111111111111111111111', to: '0x3333333333333333333333333333333333333333', amount: wei(99), price: BigInt(10) }];
		const hashA = ethers.keccak256(encodeTransfers(sampleTransfers));
		const hashB = ethers.keccak256(encodeTransfers(modified));
		expect(hashA).not.toBe(hashB);
	});

	test('hash is a valid 0x-prefixed hex string', () => {
		const hash = ethers.keccak256(encodeTransfers(sampleTransfers));
		expect(hash).toMatch(/^0x[0-9a-fA-F]{64}$/);
	});
});


describe('computeClearingPrice', () => {
	test('balanced supply and demand yields base price', () => {
		const price = calculateClearingPrice(10, 10);
		expect(price).toBeCloseTo(PRICE_CONSTANTS.BASE_PRICE_PER_KWH);
	});

	test('scarce energy (more deficit than surplus) increases price', () => {
		const price = calculateClearingPrice(5, 10);
		expect(price).toBeGreaterThan(PRICE_CONSTANTS.BASE_PRICE_PER_KWH);
	});

	test('abundant energy (more surplus than deficit) decreases price', () => {
		const price = calculateClearingPrice(10, 5);
		expect(price).toBeLessThan(PRICE_CONSTANTS.BASE_PRICE_PER_KWH);
	});

	test('price does not exceed maximum limit', () => {
		const price = calculateClearingPrice(1, 1000);
		expect(price).toBeLessThanOrEqual(PRICE_CONSTANTS.MAX_PRICE_PER_KWH);
	});

	test('price does not go below minimum limit', () => {
		const price = calculateClearingPrice(1000, 1);
		expect(price).toBeGreaterThanOrEqual(PRICE_CONSTANTS.MIN_PRICE_PER_KWH);
	});

	test('no trades (zero surplus or deficit) returns base price', () => {
		const price1 = calculateClearingPrice(0, 10);
		const price2 = calculateClearingPrice(10, 0);
		expect(price1).toBeCloseTo(PRICE_CONSTANTS.BASE_PRICE_PER_KWH);
		expect(price2).toBeCloseTo(PRICE_CONSTANTS.BASE_PRICE_PER_KWH);
	});

	test('extreme imbalance still respects price bounds', () => {
		const price = calculateClearingPrice(1, 1000000);
		expect(price).toBeLessThanOrEqual(PRICE_CONSTANTS.MAX_PRICE_PER_KWH);

		const price2 = calculateClearingPrice(1000000, 1);
		expect(price2).toBeGreaterThanOrEqual(PRICE_CONSTANTS.MIN_PRICE_PER_KWH);
	});

	test('price is calculated correctly for known ratios', () => {
		const price = calculateClearingPrice(2, 4); // deficit is double the surplus
		const expectedPrice = PRICE_CONSTANTS.BASE_PRICE_PER_KWH * (4 / 2);
		expect(price).toBeCloseTo(expectedPrice);
	});

	test('price is calculated correctly for inverse ratios', () => {
		const price = calculateClearingPrice(4, 2); // surplus is double the deficit
		const expectedPrice = PRICE_CONSTANTS.BASE_PRICE_PER_KWH * (2 / 4);
		expect(price).toBeCloseTo(expectedPrice);
	});

	test('price is capped at max when ratio is extreme', () => {
		const price = calculateClearingPrice(1, 100000);
		expect(price).toBeLessThanOrEqual(PRICE_CONSTANTS.MAX_PRICE_PER_KWH);
	});

	test('price is floored at min when ratio is extreme', () => {
		const price = calculateClearingPrice(100000, 1);
		expect(price).toBeGreaterThanOrEqual(PRICE_CONSTANTS.MIN_PRICE_PER_KWH);
	});

	test('price is exactly at max when ratio is extreme', () => {
		const price = calculateClearingPrice(1, 1000000);
		expect(price).toBe(PRICE_CONSTANTS.MAX_PRICE_PER_KWH);
	});

	test('price is exactly at min when ratio is extreme', () => {
		const price = calculateClearingPrice(1000000, 1);
		expect(price).toBe(PRICE_CONSTANTS.MIN_PRICE_PER_KWH);
	});

	test('zero surplus does not throw and returns base price', () => {
		expect(() => calculateClearingPrice(0, 10)).not.toThrow();
		expect(calculateClearingPrice(0, 10)).toBeCloseTo(PRICE_CONSTANTS.BASE_PRICE_PER_KWH);
	});
	
	test('zero deficit does not throw and returns base price', () => {
		expect(() => calculateClearingPrice(10, 0)).not.toThrow();
		expect(calculateClearingPrice(10, 0)).toBeCloseTo(PRICE_CONSTANTS.BASE_PRICE_PER_KWH);
	});

	test('both zero surplus and deficit returns base price', () => {
		expect(() => calculateClearingPrice(0, 0)).not.toThrow();
		expect(calculateClearingPrice(0, 0)).toBeCloseTo(PRICE_CONSTANTS.BASE_PRICE_PER_KWH);
	});

	test('price is calculated correctly for fractional ratios', () => {
		const price = calculateClearingPrice(3, 7); // deficit is more than double the surplus
		// The expected price is calculated as the base price multiplied by the ratio of total deficit to total surplus.
		// In this case, the expected price is the base price multiplied by (7 / 3).
		// However, we also need to ensure that this calculated price does not exceed the maximum price limit defined in PRICE_CONSTANTS.
		// Therefore, we take the minimum of the calculated expected price and the maximum price limit to get the final clamped price.
		// This ensures that the price remains within the defined bounds, even when the calculated price based on the ratio exceeds the maximum limit.
		const expectedPrice = PRICE_CONSTANTS.BASE_PRICE_PER_KWH * (7 / 3);
		const clampedPrice = Math.min(expectedPrice, PRICE_CONSTANTS.MAX_PRICE_PER_KWH);
		expect(price).toBeCloseTo(clampedPrice);
	});

	test('price is calculated correctly for fractional ratios inverse', () => {
		const price = calculateClearingPrice(7, 3); // surplus is more than double the deficit
		// The expected price is calculated as the base price multiplied by the ratio of total deficit to total surplus.
		// In this case, the expected price is the base price multiplied by (3 / 7).
		// However, we also need to ensure that this calculated price does not go below the minimum price limit defined in PRICE_CONSTANTS.
		// Therefore, we take the maximum of the calculated expected price and the minimum price limit to get the final clamped price.
		// This ensures that the price remains within the defined bounds, even when the calculated price based on the ratio falls below the minimum limit.
		const expectedPrice = PRICE_CONSTANTS.BASE_PRICE_PER_KWH * (3 / 7);
		const clampedPrice = Math.max(expectedPrice, PRICE_CONSTANTS.MIN_PRICE_PER_KWH);
		expect(price).toBeCloseTo(clampedPrice);
	});

	test('price is monotonic with scarcity ratio', () => {
		const lowPrice = calculateClearingPrice(10, 5); // surplus > deficit
		const midPrice = calculateClearingPrice(10, 10); // balanced
		const highPrice = calculateClearingPrice(10, 15); // deficit > surplus

		expect(lowPrice).toBeLessThan(midPrice);
		expect(midPrice).toBeLessThan(highPrice);
	});
});
