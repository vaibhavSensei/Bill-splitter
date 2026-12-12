import { allocate } from './allocate.js';
import { CHARGE_TYPES } from '../models/bill.js';

/**
 * Thrown when a bill can't be split (bad input). Has a 400 status so the
 * API (Step 2.3) can return it straight to the user as a 400 error.
 */
export class SplitError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SplitError';
    this.status = 400;
  }
}

/**
 * Works out how much each person owes.
 *
 * FAIRNESS RULES
 *   1. An item's price is split EQUALLY among the people who claimed it.
 *   2. Subtotal = the sum of a person's item shares.
 *   3. Tax, service charge and discount are split IN PROPORTION to each
 *      subtotal: whoever ordered more pays more tax. Someone who had
 *      nothing pays nothing.
 *   4. Tip: proportional by default; tipMode 'equal' splits it equally
 *      among everyone who had something.
 *   5. Each item and each charge is split on its own with allocate(), so
 *      every receipt line adds up exactly, to the paisa, and the people's
 *      totals add up exactly to the bill total.
 *
 * @param {import('../models/bill.js').Bill} bill  Money in whole paise
 * @param {Object} [options]
 * @param {'proportional'|'equal'} [options.tipMode='proportional']
 * @param {'splitAmongAll'|'error'} [options.unclaimed='splitAmongAll']
 *        What to do with an item nobody claimed.
 * @returns {{
 *   people: Array<{
 *     personId: string, name: string,
 *     items: Array<{ itemId: string, name: string, sharePaise: number, sharedWith: number }>,
 *     subtotalPaise: number,
 *     charges: Array<{ chargeId: string, type: string, label: string, amountPaise: number }>,
 *     totalPaise: number
 *   }>,
 *   summary: {
 *     itemsTotalPaise: number, chargesTotalPaise: number, computedTotalPaise: number,
 *     printedTotalPaise: number|null, matchesPrinted: boolean|null, differencePaise: number|null
 *   },
 *   warnings: string[]
 * }}
 *   Charge amounts in the result are SIGNED: discounts are negative.
 */
export function splitBill(bill, options = {}) {
  const { tipMode = 'proportional', unclaimed = 'splitAmongAll' } = options;
  if (!['proportional', 'equal'].includes(tipMode)) {
    throw new SplitError(`Unknown tipMode "${tipMode}"`);
  }
  if (!['splitAmongAll', 'error'].includes(unclaimed)) {
    throw new SplitError(`Unknown unclaimed option "${unclaimed}"`);
  }

  validateBill(bill);

  const people = bill.people;
  const items = bill.items ?? [];
  const charges = bill.charges ?? [];
  const n = people.length;
  const indexById = new Map(people.map((p, i) => [p.id, i]));
  const everyone = [...Array(n).keys()];
  const warnings = [];

  // ---- 1 & 2: items -> subtotals --------------------------------------
  const subtotals = new Array(n).fill(0);
  const personItems = people.map(() => []);

  items.forEach((item, itemIndex) => {
    let claimers = [...new Set(item.claimedBy ?? [])].map((id) => {
      if (!indexById.has(id)) {
        throw new SplitError(`Item "${item.name}" is claimed by unknown person "${id}"`);
      }
      return indexById.get(id);
    });

    if (claimers.length === 0) {
      if (unclaimed === 'error') {
        throw new SplitError(`Item "${item.name}" is not claimed by anyone`);
      }
      warnings.push(`"${item.name}" was not claimed by anyone, so it was split among everyone`);
      claimers = everyone;
    }

    const shares = allocate(item.pricePaise, claimers.map(() => 1), { offset: itemIndex });
    claimers.forEach((p, k) => {
      subtotals[p] += shares[k];
      personItems[p].push({
        itemId: item.id,
        name: item.name,
        sharePaise: shares[k],
        sharedWith: claimers.length,
      });
    });
  });

  // ---- 3 & 4: charges -------------------------------------------------
  const personCharges = people.map(() => []);
  const chargeTotals = new Array(n).fill(0);
  const nobodyHadAnything = subtotals.every((s) => s === 0);

  charges.forEach((charge, chargeIndex) => {
    let weights =
      charge.type === 'tip' && tipMode === 'equal'
        ? subtotals.map((s) => (s > 0 ? 1 : 0))
        : subtotals;

    if (nobodyHadAnything) {
      // e.g. every item costs 0: no subtotals to go by, so split equally
      weights = everyone.map(() => 1);
      if (charge.amountPaise > 0) {
        warnings.push(`No item amounts to go by, so "${charge.label ?? charge.type}" was split equally`);
      }
    }

    const sign = charge.type === 'discount' ? -1 : 1;
    const shares = allocate(charge.amountPaise, weights, { offset: chargeIndex });

    shares.forEach((share, p) => {
      const signed = sign * share || 0; // "|| 0" turns -0 (a zero discount) into 0
      chargeTotals[p] += signed;
      personCharges[p].push({
        chargeId: charge.id,
        type: charge.type,
        label: charge.label ?? charge.type,
        amountPaise: signed,
      });
    });
  });

  // ---- totals ---------------------------------------------------------
  const result = people.map((person, i) => ({
    personId: person.id,
    name: person.name,
    items: personItems[i],
    subtotalPaise: subtotals[i],
    charges: personCharges[i],
    totalPaise: subtotals[i] + chargeTotals[i],
  }));

  const negative = result.find((r) => r.totalPaise < 0);
  if (negative) {
    throw new SplitError(`The discount is larger than what ${negative.name} ordered`);
  }

  const itemsTotalPaise = items.reduce((s, it) => s + it.pricePaise, 0);
  const chargesTotalPaise = charges.reduce(
    (s, c) => s + (c.type === 'discount' ? -c.amountPaise : c.amountPaise), 0
  );
  const computedTotalPaise = itemsTotalPaise + chargesTotalPaise;

  const printed = Number.isSafeInteger(bill.totalPaise) ? bill.totalPaise : null;
  const differencePaise = printed === null ? null : printed - computedTotalPaise;
  if (differencePaise) {
    warnings.push(
      `Items and charges add up to ${fmt(computedTotalPaise)}, but the receipt total is ` +
      `${fmt(printed)} (a difference of ${fmt(Math.abs(differencePaise))}). Please check the items.`
    );
  }

  return {
    people: result,
    summary: {
      itemsTotalPaise,
      chargesTotalPaise,
      computedTotalPaise,
      printedTotalPaise: printed,
      matchesPrinted: printed === null ? null : differencePaise === 0,
      differencePaise,
    },
    warnings,
  };
}

// ---- helpers ------------------------------------------------------------

const fmt = (paise) => `Rs ${(paise / 100).toFixed(2)}`;

const isPaise = (v) => Number.isSafeInteger(v) && v >= 0;

function validateBill(bill) {
  if (!bill || typeof bill !== 'object') throw new SplitError('Bill is missing');

  if (!Array.isArray(bill.people) || bill.people.length === 0) {
    throw new SplitError('Add at least one person');
  }
  const ids = new Set();
  for (const p of bill.people) {
    if (!p || typeof p.id !== 'string' || !p.id) throw new SplitError('Every person needs an id');
    if (ids.has(p.id)) throw new SplitError(`Duplicate person id "${p.id}"`);
    ids.add(p.id);
  }

  if (bill.items !== undefined && !Array.isArray(bill.items)) {
    throw new SplitError('items must be a list');
  }
  for (const it of bill.items ?? []) {
    if (!isPaise(it?.pricePaise)) {
      throw new SplitError(`Item "${it?.name}" needs a price in whole paise (>= 0)`);
    }
    if (it.claimedBy !== undefined && !Array.isArray(it.claimedBy)) {
      throw new SplitError(`Item "${it.name}": claimedBy must be a list`);
    }
  }

  if (bill.charges !== undefined && !Array.isArray(bill.charges)) {
    throw new SplitError('charges must be a list');
  }
  for (const c of bill.charges ?? []) {
    if (!CHARGE_TYPES.includes(c?.type)) {
      throw new SplitError(`Unknown charge type "${c?.type}"`);
    }
    if (!isPaise(c.amountPaise)) {
      throw new SplitError(`Charge "${c.label ?? c.type}" needs an amount in whole paise (>= 0)`);
    }
  }
}
