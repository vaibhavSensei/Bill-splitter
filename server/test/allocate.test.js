import assert from 'node:assert/strict';
import { allocate } from '../src/split/allocate.js';

const sum = (a) => a.reduce((x, y) => x + y, 0);

describe('allocate (largest remainder)', () => {
  it('splits Rs 100 among 3 people with no paisa lost', () => {
    const shares = allocate(10000, [1, 1, 1]);
    assert.deepEqual(shares, [3334, 3333, 3333]);
    assert.equal(sum(shares), 10000);
  });

  it('splits exactly when it divides evenly', () => {
    assert.deepEqual(allocate(9000, [1, 1, 1]), [3000, 3000, 3000]);
  });

  it('splits in proportion to the weights', () => {
    // Rs 10 tax on subtotals of Rs 100 / 300 -> 1:3
    assert.deepEqual(allocate(1000, [10000, 30000]), [250, 750]);
  });

  it('gives the extra paisa to the biggest fraction, not the first person', () => {
    // 100 * [1, 2] / 3 = 33.33, 66.67 -> the .67 is the bigger fraction
    assert.deepEqual(allocate(100, [1, 2]), [33, 67]);
  });

  it('uses offset to decide who gets the extra paisa on a tie', () => {
    assert.deepEqual(allocate(10000, [1, 1, 1], { offset: 0 }), [3334, 3333, 3333]);
    assert.deepEqual(allocate(10000, [1, 1, 1], { offset: 1 }), [3333, 3334, 3333]);
    assert.deepEqual(allocate(10000, [1, 1, 1], { offset: 2 }), [3333, 3333, 3334]);
    assert.deepEqual(allocate(10000, [1, 1, 1], { offset: 5 }), [3333, 3333, 3334]);
  });

  it('never gives anything to a zero weight', () => {
    const shares = allocate(10001, [0, 1, 0, 1, 0]);
    assert.equal(shares[0] + shares[2] + shares[4], 0);
    assert.equal(sum(shares), 10001);
  });

  it('handles a zero total', () => {
    assert.deepEqual(allocate(0, [3, 5]), [0, 0]);
  });

  it('rejects bad input', () => {
    assert.throws(() => allocate(10.5, [1]), RangeError);
    assert.throws(() => allocate(-1, [1]), RangeError);
    assert.throws(() => allocate(100, []), RangeError);
    assert.throws(() => allocate(100, [0, 0]), RangeError);
    assert.throws(() => allocate(100, [1.5, 1]), RangeError);
  });

  it('always adds up exactly (1000 random cases)', () => {
    const rand = mulberry32(42);
    for (let t = 0; t < 1000; t++) {
      const total = Math.floor(rand() * 1_000_000);
      const n = 1 + Math.floor(rand() * 8);
      const weights = Array.from({ length: n }, () => Math.floor(rand() * 50_000));
      if (sum(weights) === 0) weights[0] = 1;
      const shares = allocate(total, weights, { offset: t });

      assert.equal(sum(shares), total);
      // each share is within 1 paisa of its exact (decimal) share
      shares.forEach((s, i) => {
        const exact = (total * weights[i]) / sum(weights);
        assert.ok(Math.abs(s - exact) < 1, `share ${s} vs exact ${exact}`);
      });
    }
  });
});

// Small seeded random generator, so the random tests give the same results every run
export function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
