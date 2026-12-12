import assert from 'node:assert/strict';
import fs from 'node:fs';
import { splitBill, SplitError } from '../src/split/splitBill.js';
import { mulberry32 } from './allocate.test.js';

const A = { id: 'a', name: 'Asha' };
const B = { id: 'b', name: 'Bilal' };
const C = { id: 'c', name: 'Chetan' };

const item = (id, pricePaise, claimedBy) => ({ id, name: id, qty: 1, pricePaise, claimedBy });
const charge = (id, type, amountPaise) => ({ id, type, label: id, amountPaise });
const totals = (r) => Object.fromEntries(r.people.map((p) => [p.personId, p.totalPaise]));
const sumTotals = (r) => r.people.reduce((s, p) => s + p.totalPaise, 0);

describe('splitBill', () => {
  it('splits one shared item equally', () => {
    const r = splitBill({ people: [A, B], items: [item('pizza', 50000, ['a', 'b'])] });
    assert.deepEqual(totals(r), { a: 25000, b: 25000 });
    assert.deepEqual(r.warnings, []);
  });

  it('charges each person only for what they claimed', () => {
    const r = splitBill({
      people: [A, B],
      items: [item('dosa', 12000, ['a']), item('thali', 30000, ['b'])],
    });
    assert.deepEqual(totals(r), { a: 12000, b: 30000 });
  });

  it('splits Rs 100 among 3 with no paisa lost', () => {
    const r = splitBill({ people: [A, B, C], items: [item('cake', 10000, ['a', 'b', 'c'])] });
    assert.equal(sumTotals(r), 10000);
    assert.deepEqual(r.people.map((p) => p.totalPaise).sort(), [3333, 3333, 3334]);
  });

  it('splits tax in proportion to each subtotal', () => {
    // Asha Rs 100, Bilal Rs 300; tax Rs 20 -> 5 / 15
    const r = splitBill({
      people: [A, B],
      items: [item('x', 10000, ['a']), item('y', 30000, ['b'])],
      charges: [charge('gst', 'tax', 2000)],
    });
    assert.deepEqual(totals(r), { a: 10500, b: 31500 });
  });

  it('a person who had nothing pays nothing, not even tax', () => {
    const r = splitBill({
      people: [A, B, C],
      items: [item('x', 20000, ['a', 'b'])],
      charges: [charge('gst', 'tax', 1000), charge('svc', 'service', 1000)],
    });
    assert.equal(totals(r).c, 0);
    assert.equal(sumTotals(r), 22000);
  });

  it('works with no charges (zero tax)', () => {
    const r = splitBill({ people: [A], items: [item('x', 9999, ['a'])], charges: [] });
    assert.equal(r.people[0].totalPaise, 9999);
    assert.equal(r.summary.chargesTotalPaise, 0);
  });

  it('subtracts a discount in proportion', () => {
    // subtotals 10000 / 30000, discount 4000 -> -1000 / -3000
    const r = splitBill({
      people: [A, B],
      items: [item('x', 10000, ['a']), item('y', 30000, ['b'])],
      charges: [charge('off', 'discount', 4000)],
    });
    assert.deepEqual(totals(r), { a: 9000, b: 27000 });
    assert.equal(r.people[0].charges[0].amountPaise, -1000);
    assert.equal(r.summary.computedTotalPaise, 36000);
  });

  it('a zero discount gives 0, not -0', () => {
    const r = splitBill({
      people: [A],
      items: [item('x', 1000, ['a'])],
      charges: [charge('off', 'discount', 0)],
    });
    assert.ok(Object.is(r.people[0].charges[0].amountPaise, 0));
  });

  it('splits the tip in proportion by default', () => {
    const r = splitBill({
      people: [A, B],
      items: [item('x', 10000, ['a']), item('y', 30000, ['b'])],
      charges: [charge('tip', 'tip', 4000)],
    });
    assert.deepEqual(totals(r), { a: 11000, b: 33000 });
  });

  it('tipMode "equal" splits the tip equally among people who had something', () => {
    const r = splitBill(
      {
        people: [A, B, C],
        items: [item('x', 10000, ['a']), item('y', 30000, ['b'])],
        charges: [charge('tip', 'tip', 4000)],
      },
      { tipMode: 'equal' }
    );
    assert.deepEqual(totals(r), { a: 12000, b: 32000, c: 0 });
  });

  it('splits an unclaimed item among everyone, with a warning', () => {
    const r = splitBill({ people: [A, B], items: [item('water', 4000, [])] });
    assert.deepEqual(totals(r), { a: 2000, b: 2000 });
    assert.equal(r.warnings.length, 1);
    assert.match(r.warnings[0], /water/);
  });

  it('unclaimed "error" mode refuses to split', () => {
    assert.throws(
      () => splitBill({ people: [A], items: [item('water', 4000, [])] }, { unclaimed: 'error' }),
      SplitError
    );
  });

  it('warns when items and charges do not add up to the printed total', () => {
    const r = splitBill({ people: [A], items: [item('x', 10000, ['a'])], totalPaise: 10500 });
    assert.equal(r.summary.matchesPrinted, false);
    assert.equal(r.summary.differencePaise, 500);
    assert.match(r.warnings[0], /Rs 5\.00/);
  });

  it('reports a match when the totals agree', () => {
    const r = splitBill({ people: [A], items: [item('x', 10000, ['a'])], totalPaise: 10000 });
    assert.equal(r.summary.matchesPrinted, true);
    assert.deepEqual(r.warnings, []);
  });

  it('splits charges equally when no item has a price', () => {
    const r = splitBill({
      people: [A, B],
      items: [item('free', 0, ['a'])],
      charges: [charge('cover', 'service', 1000)],
    });
    assert.deepEqual(totals(r), { a: 500, b: 500 });
    assert.equal(r.warnings.length, 1);
  });

  it('counts a person only once even if claimedBy lists them twice', () => {
    const r = splitBill({ people: [A, B], items: [item('x', 1000, ['a', 'a', 'b'])] });
    assert.deepEqual(totals(r), { a: 500, b: 500 });
  });

  describe('rejects bad input with SplitError', () => {
    const bad = {
      'no people': { people: [], items: [] },
      'duplicate person ids': { people: [A, { ...A }] },
      'unknown person in claimedBy': { people: [A], items: [item('x', 100, ['zz'])] },
      'non-integer paise': { people: [A], items: [item('x', 99.5, ['a'])] },
      'negative price': { people: [A], items: [item('x', -100, ['a'])] },
      'unknown charge type': { people: [A], charges: [charge('c', 'gst', 100)] },
      'discount bigger than the bill': {
        people: [A],
        items: [item('x', 1000, ['a'])],
        charges: [charge('d', 'discount', 2000)],
      },
    };
    for (const [name, bill] of Object.entries(bad)) {
      it(name, () => assert.throws(() => splitBill(bill), SplitError));
    }
    it('unknown option values', () => {
      assert.throws(() => splitBill({ people: [A] }, { tipMode: 'random' }), SplitError);
    });
  });

  it('splits the sample restaurant bill correctly', () => {
    const bill = JSON.parse(fs.readFileSync(new URL('../data/sample-bill.json', import.meta.url)));
    const r = splitBill(bill);

    assert.deepEqual(
      r.people.map((p) => [p.name, p.subtotalPaise, p.totalPaise]),
      [
        ['Rahul', 26666, 29331],
        ['Priya', 32667, 35935],
        ['Amit', 36667, 40334],
      ]
    );
    assert.equal(sumTotals(r), 105600);
    assert.equal(r.summary.matchesPrinted, true);
    assert.deepEqual(r.warnings, []);
  });

  it('always adds up exactly: per person, per item, per charge (500 random bills)', () => {
    const rand = mulberry32(7);
    const pick = (n) => Math.floor(rand() * n);
    const types = ['tax', 'service', 'tip', 'discount'];

    for (let t = 0; t < 500; t++) {
      const people = Array.from({ length: 1 + pick(6) }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
      const items = Array.from({ length: pick(10) }, (_, i) =>
        item(`i${i}`, pick(100000), people.filter(() => rand() < 0.5).map((p) => p.id))
      );
      const itemsSum = items.reduce((s, it) => s + it.pricePaise, 0);
      const charges = Array.from({ length: pick(4) }, (_, i) => {
        const type = types[pick(4)];
        // keep discounts small enough to be valid
        const amount = type === 'discount' ? pick(Math.floor(itemsSum / 10) + 1) : pick(20000);
        return charge(`c${i}`, type, amount);
      });

      let r;
      try {
        r = splitBill({ people, items, charges }, { tipMode: rand() < 0.5 ? 'equal' : 'proportional' });
      } catch (e) {
        if (e instanceof SplitError && /discount/.test(e.message)) continue; // valid refusal
        throw e;
      }

      assert.equal(sumTotals(r), r.summary.computedTotalPaise, `bill ${t}: people`);

      for (const it of items) {
        const shares = r.people.flatMap((p) => p.items.filter((x) => x.itemId === it.id));
        assert.equal(shares.reduce((s, x) => s + x.sharePaise, 0), it.pricePaise, `bill ${t}: item ${it.id}`);
      }
      for (const c of charges) {
        const shares = r.people.flatMap((p) => p.charges.filter((x) => x.chargeId === c.id));
        const expected = c.type === 'discount' ? -c.amountPaise || 0 : c.amountPaise;
        assert.equal(shares.reduce((s, x) => s + x.amountPaise, 0), expected, `bill ${t}: charge ${c.id}`);
      }
    }
  });
});
