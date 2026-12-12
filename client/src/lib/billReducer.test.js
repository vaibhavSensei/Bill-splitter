import { describe, it, expect } from 'vitest';
import { billReducer, initialBill, stepErrors, toApiBill, billSums } from './billReducer.js';
import { sampleBill } from './sampleBill.js';

const run = (state, ...actions) => actions.reduce(billReducer, state);
const sample = () => structuredClone(sampleBill);

describe('billReducer', () => {
  it('adds, edits and removes items', () => {
    let s = run(initialBill, { type: 'add-item' });
    const id = s.items[0].id;
    s = run(s, { type: 'update-item', id, patch: { name: 'Tea', pricePaise: 2000 } });
    expect(s.items[0]).toMatchObject({ name: 'Tea', pricePaise: 2000, claimedBy: [] });
    s = run(s, { type: 'remove-item', id });
    expect(s.items).toEqual([]);
  });

  it('ignores blank names when adding a person', () => {
    expect(run(initialBill, { type: 'add-person', name: '   ' }).people).toEqual([]);
    expect(run(initialBill, { type: 'add-person', name: ' Asha ' }).people[0].name).toBe('Asha');
  });

  it('toggles a claim on and off', () => {
    let s = run(sample(), { type: 'toggle-claim', itemId: 'i3', personId: 'p1' });
    expect(s.items.find((i) => i.id === 'i3').claimedBy).toEqual(['p3', 'p1']);
    s = run(s, { type: 'toggle-claim', itemId: 'i3', personId: 'p1' });
    expect(s.items.find((i) => i.id === 'i3').claimedBy).toEqual(['p3']);
  });

  it('claim-all gives an item to everyone; clear-claims empties it', () => {
    let s = run(sample(), { type: 'claim-all', itemId: 'i3' });
    expect(s.items.find((i) => i.id === 'i3').claimedBy).toEqual(['p1', 'p2', 'p3']);
    s = run(s, { type: 'clear-claims', itemId: 'i3' });
    expect(s.items.find((i) => i.id === 'i3').claimedBy).toEqual([]);
  });

  it('removing a person removes their claims and clears them as payer', () => {
    const s = run(sample(), { type: 'remove-person', id: 'p1' });
    expect(s.people.map((p) => p.id)).toEqual(['p2', 'p3']);
    expect(s.items.some((i) => i.claimedBy.includes('p1'))).toBe(false);
    expect(s.payee.personId).toBe('');
  });

  it('does not change the state it was given', () => {
    const before = sample();
    const copy = structuredClone(before);
    run(before, { type: 'toggle-claim', itemId: 'i1', personId: 'p3' }, { type: 'remove-person', id: 'p2' });
    expect(before).toEqual(copy);
  });

  it('load makes a copy, so editing later does not change the sample', () => {
    const s = run(initialBill, { type: 'load', bill: sampleBill });
    s.items[0].name = 'changed';
    expect(sampleBill.items[0].name).toBe('Paneer Butter Masala');
  });
});

describe('billSums', () => {
  it('adds items and charges, subtracting discounts', () => {
    const s = sample();
    expect(billSums(s)).toEqual({ items: 96000, charges: 9600, total: 105600 });
    s.charges.push({ id: 'd', type: 'discount', label: '', amountPaise: 600 });
    expect(billSums(s).total).toBe(105000);
  });
});

describe('stepErrors', () => {
  it('bill step needs named, priced items and a valid UPI ID', () => {
    expect(stepErrors('bill', initialBill)).toContain('Add at least one item');

    let s = run(initialBill, { type: 'add-item' });
    expect(stepErrors('bill', s)).toEqual(['Every item needs a name', 'Every item needs a price']);

    s = sample();
    expect(stepErrors('bill', s)).toEqual([]);
    s.payee.upiId = 'nope';
    expect(stepErrors('bill', s)).toEqual(['UPI ID should look like name@bank']);
  });

  it('people step needs someone', () => {
    expect(stepErrors('people', initialBill)).toEqual(['Add at least one person']);
    expect(stepErrors('people', sample())).toEqual([]);
  });
});

describe('toApiBill', () => {
  it('uses the chosen person as the payee', () => {
    const s = sample();
    s.payee.upiId = ' rahul@okicici ';
    expect(toApiBill(s).payee).toEqual({ name: 'Rahul', upiId: 'rahul@okicici', personId: 'p1' });
  });

  it('uses the typed name when the payer is someone else, and leaves out empty fields', () => {
    const s = sample();
    s.payee = { upiId: '', personId: '', name: ' Mom ' };
    s.merchant = '  ';
    s.totalPaise = null;
    const api = toApiBill(s);
    expect(api.payee).toEqual({ name: 'Mom' });
    expect(api.merchant).toBeUndefined();
    expect(api.totalPaise).toBeUndefined();
  });
});
