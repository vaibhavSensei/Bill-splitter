import assert from 'node:assert/strict';
import {
  parseReceipt,
  parseItemLine,
  findNumbers,
  fixNumberTokens,
  findDate,
  tidyCase,
} from '../src/receipt/parseReceipt.js';
import { splitBill } from '../src/split/splitBill.js';
import { RECEIPTS } from './fixtures/receipts.js';

const paiseOf = (line) => findNumbers(line).filter((n) => !n.percent).map((n) => n.paise);

describe('parseReceipt: helpers', () => {
  it('fixes OCR letter/digit mix-ups only inside numbers', () => {
    assert.equal(fixNumberTokens('Cappuccino l8O.OO'), 'Cappuccino 180.00');
    assert.equal(fixNumberTokens('Total 595.0O'), 'Total 595.00');
    assert.equal(fixNumberTokens('COKE BOOST SOS'), 'COKE BOOST SOS'); // words untouched
  });

  it('reads Indian and messy number formats as paise', () => {
    assert.deepEqual(paiseOf('Grand Total 1,05,600.00'), [10560000]);
    assert.deepEqual(paiseOf('Total 1,250'), [125000]);
    assert.deepEqual(paiseOf('Naan 280,00'), [28000]); // decimal comma
    assert.deepEqual(paiseOf('Tea 45'), [4500]);
    assert.deepEqual(paiseOf('CGST @2.5% 24.00'), [2400]); // the 2.5% is not money
  });

  it('reads a decimal point misread as ":" in prices, but not in times', () => {
    const out = parseReceipt('Gulab Jamun 1 120:00\nTotal 120;00');
    assert.deepEqual(out.items.map((i) => i.pricePaise), [12000]);
    assert.equal(out.totalPaise, 12000);
    assert.equal(parseReceipt('Time 21:14\nTea 20.00\nTotal 20.00').items.length, 1);
  });

  it('marks negatives and skips percentages', () => {
    const [n] = findNumbers('Round Off -0.50');
    assert.equal(n.negative, true);
    assert.equal(n.paise, 50);
    assert.equal(findNumbers('Service 5% 48.00').filter((x) => x.percent).length, 1);
  });

  it('works out qty and price from different column layouts', () => {
    const cases = [
      ['Paneer Butter Masala 1 280.00 280.00', 'Paneer Butter Masala', 1, 28000],
      ['Butter Naan 4 50.00 200.00', 'Butter Naan', 4, 20000],
      ['Butter Naan 4 200.00', 'Butter Naan', 4, 20000],
      ['Coke 60.00 120.00', 'Coke', 2, 12000],
      ['TANDOORI ROTI 6 x 25.00 150.00', 'Tandoori Roti', 6, 15000],
      ['2 Butter Naan 200.00', 'Butter Naan', 2, 20000],
      ['1. Coke 60.00', 'Coke', 1, 6000],
      ['Butter Naan x4 200.00', 'Butter Naan', 4, 20000],
      ['7UP 40.00', '7UP', 1, 4000],
      ['Masala Chai 3 45.00 135.00', 'Masala Chai', 3, 13500],
    ];
    for (const [line, name, qty, price] of cases) {
      const it = parseItemLine(line);
      assert.ok(it, `no item from "${line}"`);
      assert.deepEqual([it.name, it.qty, it.pricePaise], [name, qty, price], line);
    }
  });

  it('finds dates in common formats', () => {
    assert.equal(findDate(['Date: 11/12/2026']), '2026-12-11');
    assert.equal(findDate(['Dt 05-01-27 10:30']), '2027-01-05');
    assert.equal(findDate(['12 Dec 2026']), '2026-12-12');
    assert.equal(findDate(['31/02/2026']), undefined); // not a real date
  });

  it('title-cases shouty names but keeps tax acronyms', () => {
    assert.equal(tidyCase('VEG BIRYANI'), 'Veg Biryani');
    assert.equal(tidyCase('CGST @2.5%'), 'CGST @2.5%');
    assert.equal(tidyCase('Cold Brew'), 'Cold Brew');
  });
});

describe('parseReceipt: whole receipts', () => {
  for (const r of RECEIPTS) {
    it(r.name, () => {
      const out = parseReceipt(r.text);
      const e = r.expect;

      assert.deepEqual(
        out.items.map((it) => [it.name, it.qty, it.pricePaise]),
        e.items,
        'items'
      );
      assert.deepEqual(out.charges.map((c) => [c.type, c.amountPaise]), e.charges, 'charges');
      assert.equal(out.totalPaise, e.totalPaise, 'total');
      if ('subtotalPaise' in e) assert.equal(out.subtotalPaise, e.subtotalPaise, 'subtotal');
      if ('merchant' in e) assert.equal(out.merchant, e.merchant, 'merchant');
      if ('date' in e) assert.equal(out.date, e.date, 'date');
      assert.equal(out.warnings.length, e.warnings, `warnings: ${out.warnings.join(' | ')}`);
    });
  }

  it('every parsed receipt can go straight into splitBill', () => {
    for (const r of RECEIPTS) {
      const out = parseReceipt(r.text);
      const bill = { ...out, people: [{ id: 'a', name: 'A' }] };
      const split = splitBill(bill); // unclaimed items -> split among everyone
      if (r.expect.warnings === 0) assert.equal(split.summary.matchesPrinted, true, r.name);
    }
  });

  it('never "fixes" a ₹ misread on a receipt that already adds up', () => {
    const out = parseReceipt('Cafe\nCold Coffee 2 350.00\nVeg Burger 1 270.00\nTotal 620.00');
    assert.deepEqual(out.items.map((i) => i.pricePaise), [35000, 27000]);
    assert.deepEqual(out.warnings, []);
  });

  it('fixes a ₹ misread with no subtotal, using only the total', () => {
    const out = parseReceipt('Cafe\nCold Coffee 7350.00\nVeg Burger 270.00\nTotal 620.00');
    assert.deepEqual(out.items.map((i) => i.pricePaise), [35000, 27000]);
    assert.equal(out.warnings.length, 1);
    assert.match(out.warnings[0], /₹ sign was read as a digit on 1 amount/);
  });

  it('leaves the amounts alone when a real ₹ was read on the line', () => {
    const out = parseReceipt('Cafe\nCold Coffee ₹3350.00\nTotal 350.00');
    assert.equal(out.items[0].pricePaise, 335000);
    assert.equal(out.warnings.length, 1); // the normal "off by" warning
  });

  it('reads a leading "2 x Name" qty and joins a wrapped name line', () => {
    const out = parseReceipt('2 x Masala Dosa 240.00\n1 x Paneer Butter 295.00\nMasala\nTotal 535.00');
    assert.deepEqual(
      out.items.map((i) => [i.name, i.qty, i.pricePaise]),
      [
        ['Masala Dosa', 2, 24000],
        ['Paneer Butter Masala', 1, 29500],
      ]
    );
  });

  it('handles empty or garbage input without crashing', () => {
    for (const t of ['', '   ', '|||| ~~~ ::', null, undefined, '12345\n67890']) {
      const out = parseReceipt(t);
      assert.deepEqual(out.items, []);
      assert.ok(out.warnings.length > 0);
    }
  });

  it('gives each line a label for the debug view', () => {
    const out = parseReceipt(RECEIPTS[0].text);
    const label = (start) => out.lines.find((l) => l.text.startsWith(start))?.label;
    assert.equal(label('SPICE GARDEN'), 'MERCHANT');
    assert.equal(label('GSTIN'), 'IGNORE');
    assert.equal(label('Coke'), 'ITEM');
    assert.equal(label('Sub Total'), 'SUBTOTAL');
    assert.equal(label('Grand Total'), 'TOTAL');
    assert.equal(label('Cash'), 'IGNORE');
  });
});
