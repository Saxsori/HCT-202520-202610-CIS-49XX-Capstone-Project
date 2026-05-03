import { simpleGreedyMatch } from '../energy/matching-algo';
import { encodeTransfers } from '../energy/commitment-algo';
import { ethers } from 'ethers';


// ═════════════════════════════════════════════════════════════
// TESTS: simpleGreedyMatch
// ═════════════════════════════════════════════════════════════
describe('simpleGreedyMatch', () => {

  test('no nodes → no matches', () => {
    expect(simpleGreedyMatch([], [])).toEqual([]);
  });

  test('only surplus, no deficit → no matches', () => {
    expect(simpleGreedyMatch([{ id: 'A', amount: 10 }], [])).toEqual([]);
  });

  test('only deficit, no surplus → no matches', () => {
    expect(simpleGreedyMatch([], [{ id: 'B', amount: 5 }])).toEqual([]);
  });

  test('exact 1:1 match', () => {
    const result = simpleGreedyMatch(
      [{ id: 'A', amount: 10 }],
      [{ id: 'B', amount: 10 }]
    );
    expect(result).toEqual([{ from: 'A', to: 'B', amount: 10 }]);
  });

  test('surplus larger than deficit → partial use of surplus', () => {
    const result = simpleGreedyMatch(
      [{ id: 'A', amount: 15 }],
      [{ id: 'B', amount: 5 }]
    );
    expect(result).toEqual([{ from: 'A', to: 'B', amount: 5 }]);
  });

  test('deficit larger than surplus → partial fill of deficit', () => {
    const result = simpleGreedyMatch(
      [{ id: 'A', amount: 5 }],
      [{ id: 'B', amount: 15 }]
    );
    expect(result).toEqual([{ from: 'A', to: 'B', amount: 5 }]);
  });

  test('one surplus serves multiple deficits', () => {
    const result = simpleGreedyMatch(
      [{ id: 'A', amount: 10 }],
      [{ id: 'B', amount: 3 }, { id: 'C', amount: 7 }]
    );
    expect(result).toEqual([
      { from: 'A', to: 'B', amount: 3 },
      { from: 'A', to: 'C', amount: 7 },
    ]);
  });

  test('multiple surpluses serve one deficit', () => {
    const result = simpleGreedyMatch(
      [{ id: 'A', amount: 4 }, { id: 'B', amount: 6 }],
      [{ id: 'C', amount: 10 }]
    );
    expect(result).toEqual([
      { from: 'A', to: 'C', amount: 4 },
      { from: 'B', to: 'C', amount: 6 },
    ]);
  });

  test('total amounts match correctly across multiple nodes', () => {
    const result = simpleGreedyMatch(
      [{ id: 'A', amount: 6 }, { id: 'B', amount: 4 }],
      [{ id: 'C', amount: 3 }, { id: 'D', amount: 7 }]
    );
    const totalTraded = result.reduce((sum, m) => sum + m.amount, 0);
    expect(totalTraded).toBe(10); // min(total surplus, total deficit)
  });

});

// ═════════════════════════════════════════════════════════════
// TESTS: encodeTransfers / hash determinism
// ═════════════════════════════════════════════════════════════
describe('encodeTransfers hash determinism', () => {

  const sampleTransfers = [
    { from: 'prosumer_1', to: 'consumer_1', amount: BigInt(5) },
    { from: 'prosumer_2', to: 'consumer_2', amount: BigInt(3) },
  ];

  test('same input always produces same hash', () => {
    const hash1 = ethers.keccak256(encodeTransfers(sampleTransfers));
    const hash2 = ethers.keccak256(encodeTransfers(sampleTransfers));
    expect(hash1).toBe(hash2);
  });

  test('different amounts produce different hashes', () => {
    const modified = [{ from: 'prosumer_1', to: 'consumer_1', amount: BigInt(99) }];
    const hashA = ethers.keccak256(encodeTransfers(sampleTransfers));
    const hashB = ethers.keccak256(encodeTransfers(modified));
    expect(hashA).not.toBe(hashB);
  });

  test('hash is a valid 0x-prefixed hex string', () => {
    const hash = ethers.keccak256(encodeTransfers(sampleTransfers));
    expect(hash).toMatch(/^0x[0-9a-fA-F]{64}$/);
  });

});