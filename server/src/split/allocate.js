/**
 * Splits a whole number of paise into parts in proportion to some weights,
 * so the parts are whole paise and ALWAYS add up exactly to the total.
 *
 * METHOD: "largest remainder" (also called Hamilton's method)
 *   1. Give each part the rounded-down share: floor(total * weight / sum).
 *   2. A few paise are left over (always fewer than the number of parts).
 *   3. Give them, one each, to the parts with the biggest dropped fraction.
 *
 *   Example: Rs 100 among 3 people = 10000 paise, weights [1, 1, 1]
 *     floors     -> 3333, 3333, 3333   (9999, so 1 paisa is left)
 *     fractions  -> all equal (.333)   -> a tie, broken by `offset`
 *     result     -> 3334, 3333, 3333   (adds up to exactly 10000)
 *
 * Ordinary rounding is wrong here: 3 x round(3333.33) = 9999, so a paisa
 * goes missing. Rounding each share up overcharges people.
 *
 * TIES: when fractions are equal, people are tried in turn starting from
 * index `offset`. Changing the offset for each item or charge means the
 * same person isn't always the one who pays the extra paisa.
 *
 * All the maths uses whole numbers (the remainders are compared as exact
 * whole numbers, not decimals), so there are no floating-point surprises.
 *
 * @param {number}   total    Whole paise to split, >= 0
 * @param {number[]} weights  Whole numbers >= 0, at least one above 0
 * @param {{offset?: number}} [opts]
 * @returns {number[]} Whole paise, same length as weights, adding up to total
 */
export function allocate(total, weights, { offset = 0 } = {}) {
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new RangeError(`total must be a non-negative integer, got ${total}`);
  }
  if (!Array.isArray(weights) || weights.length === 0) {
    throw new RangeError('weights must be a non-empty array');
  }
  for (const w of weights) {
    if (!Number.isSafeInteger(w) || w < 0) {
      throw new RangeError(`weights must be non-negative integers, got ${w}`);
    }
  }

  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) throw new RangeError('at least one weight must be > 0');
  if (!Number.isSafeInteger(total * sum)) {
    throw new RangeError('amount too large to split exactly');
  }

  const n = weights.length;
  const shares = new Array(n);
  const remainders = new Array(n);
  let given = 0;

  for (let i = 0; i < n; i++) {
    const product = total * weights[i]; // safe: product <= total * sum
    remainders[i] = product % sum;
    shares[i] = (product - remainders[i]) / sum; // exact floor
    given += shares[i];
  }

  const rank = (i) => (((i - offset) % n) + n) % n; // turn order for ties
  const order = [...Array(n).keys()].sort(
    (a, b) => remainders[b] - remainders[a] || rank(a) - rank(b)
  );

  // Fewer paise are left over than there are parts with a remainder above
  // zero, so a part with weight 0 never gets an extra paisa.
  for (let k = 0; k < total - given; k++) shares[order[k]] += 1;

  return shares;
}
