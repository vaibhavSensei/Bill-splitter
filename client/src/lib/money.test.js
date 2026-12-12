import { describe, it, expect } from 'vitest';
import { parseRupees, paiseToInput, formatRupees } from './money.js';

describe('parseRupees', () => {
  it.each([
    ['245', 24500],
    ['245.5', 24550],
    ['245.50', 24550],
    ['0.29', 29], // parseFloat('0.29') * 100 = 28.999999999999996
    ['1,250.00', 125000],
    ['₹ 99', 9900],
    ['Rs. 99.9', 9990],
    ['  12  ', 1200],
    ['5.', 500],
  ])('%s -> %i paise', (text, paise) => {
    expect(parseRupees(text)).toBe(paise);
  });

  it.each(['', '   ', 'abc', '1.234', '-5', '1.2.3', '12a', null, undefined])(
    'rejects %j',
    (text) => expect(parseRupees(text)).toBeNull()
  );
});

describe('paiseToInput', () => {
  it('formats with 2 decimals, empty for null', () => {
    expect(paiseToInput(24550)).toBe('245.50');
    expect(paiseToInput(5)).toBe('0.05');
    expect(paiseToInput(null)).toBe('');
  });
});

describe('formatRupees', () => {
  it('uses Indian digit grouping', () => {
    expect(formatRupees(10560000)).toBe('₹1,05,600.00');
    expect(formatRupees(-1000)).toBe('-₹10.00');
  });
});
