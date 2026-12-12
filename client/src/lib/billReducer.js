// All bill editing goes through this one reducer (used with useReducer in
// App). The state has the same shape the server's /api/split expects, so
// sending it is just toApiBill(state).

export const UPI_ID_REGEX = /^[\w.-]{2,256}@[a-zA-Z]{2,64}$/;

let counter = 0;
export const newId = (prefix) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

export const initialBill = {
  merchant: '',
  items: [],
  people: [],
  charges: [],
  totalPaise: null, // total printed on the receipt (optional, used for checking)
  payee: { upiId: '', personId: '', name: '' },
  options: { tipMode: 'proportional' }, // or 'equal'
};

export const CHARGE_PRESETS = [
  { type: 'tax', label: 'CGST' },
  { type: 'tax', label: 'SGST' },
  { type: 'service', label: 'Service charge' },
  { type: 'tip', label: 'Tip' },
  { type: 'discount', label: 'Discount' },
];

export function billReducer(state, action) {
  switch (action.type) {
    case 'set': // top-level field: merchant, totalPaise
      return { ...state, [action.field]: action.value };

    case 'set-payee':
      return { ...state, payee: { ...state.payee, ...action.patch } };

    case 'set-option':
      return { ...state, options: { ...initialBill.options, ...state.options, [action.key]: action.value } };

    // ---- a scanned receipt replaces the items, charges and total ----
    case 'import-receipt': {
      const r = action.receipt;
      return {
        ...state,
        merchant: r.merchant || state.merchant,
        items: r.items.map((it) => ({
          id: newId('i'),
          name: it.name,
          qty: it.qty ?? 1,
          pricePaise: it.pricePaise,
          claimedBy: [],
        })),
        charges: r.charges.map((c) => ({ id: newId('c'), type: c.type, label: c.label ?? '', amountPaise: c.amountPaise })),
        totalPaise: r.totalPaise ?? null,
      };
    }

    // ---- items ----
    case 'add-item':
      return {
        ...state,
        items: [...state.items, { id: newId('i'), name: '', qty: 1, pricePaise: null, claimedBy: [] }],
      };
    case 'update-item':
      return { ...state, items: mapById(state.items, action.id, action.patch) };
    case 'remove-item':
      return { ...state, items: state.items.filter((it) => it.id !== action.id) };

    // ---- charges ----
    case 'add-charge':
      return {
        ...state,
        charges: [
          ...state.charges,
          { id: newId('c'), type: action.chargeType ?? 'tax', label: action.label ?? '', amountPaise: null },
        ],
      };
    case 'update-charge':
      return { ...state, charges: mapById(state.charges, action.id, action.patch) };
    case 'remove-charge':
      return { ...state, charges: state.charges.filter((c) => c.id !== action.id) };

    // ---- people ----
    case 'add-person': {
      const name = action.name.trim();
      if (!name) return state;
      return { ...state, people: [...state.people, { id: newId('p'), name }] };
    }
    case 'remove-person':
      // also take them off every item and, if they were the payer, clear that
      return {
        ...state,
        people: state.people.filter((p) => p.id !== action.id),
        items: state.items.map((it) => ({
          ...it,
          claimedBy: it.claimedBy.filter((pid) => pid !== action.id),
        })),
        payee: state.payee.personId === action.id ? { ...state.payee, personId: '' } : state.payee,
      };

    // ---- claiming ----
    case 'toggle-claim':
      return {
        ...state,
        items: state.items.map((it) => {
          if (it.id !== action.itemId) return it;
          const has = it.claimedBy.includes(action.personId);
          return {
            ...it,
            claimedBy: has
              ? it.claimedBy.filter((pid) => pid !== action.personId)
              : [...it.claimedBy, action.personId],
          };
        }),
      };
    case 'claim-all': // "Everyone shared this"
      return {
        ...state,
        items: mapById(state.items, action.itemId, { claimedBy: state.people.map((p) => p.id) }),
      };
    case 'clear-claims':
      return { ...state, items: mapById(state.items, action.itemId, { claimedBy: [] }) };

    case 'load':
      return { ...structuredClone(initialBill), ...structuredClone(action.bill) };
    case 'reset':
      return structuredClone(initialBill);

    default:
      throw new Error(`Unknown action: ${action.type}`);
  }
}

function mapById(list, id, patch) {
  return list.map((x) => (x.id === id ? { ...x, ...patch } : x));
}

// ---- derived values & checks ---------------------------------------------

export function billSums(bill) {
  const items = bill.items.reduce((s, it) => s + (it.pricePaise ?? 0), 0);
  const charges = bill.charges.reduce(
    (s, c) => s + (c.type === 'discount' ? -1 : 1) * (c.amountPaise ?? 0), 0
  );
  return { items, charges, total: items + charges };
}

/** Problems that stop the user leaving a step. Empty array = OK to continue. */
export function stepErrors(step, bill) {
  const errors = [];
  if (step === 'bill') {
    if (bill.items.length === 0) errors.push('Add at least one item');
    if (bill.items.some((it) => !it.name.trim())) errors.push('Every item needs a name');
    if (bill.items.some((it) => it.pricePaise === null)) errors.push('Every item needs a price');
    if (bill.charges.some((c) => c.amountPaise === null)) errors.push('Every charge needs an amount');
    const upi = bill.payee.upiId.trim();
    if (upi && !UPI_ID_REGEX.test(upi)) errors.push('UPI ID should look like name@bank');
  }
  if (step === 'people') {
    if (bill.people.length === 0) errors.push('Add at least one person');
  }
  return errors;
}

/** The state -> the body for POST /api/split. Leaves out empty optional fields. */
export function toApiBill(bill) {
  const payer = bill.people.find((p) => p.id === bill.payee.personId);
  const payee = {};
  const name = payer?.name ?? bill.payee.name.trim();
  if (name) payee.name = name;
  if (bill.payee.upiId.trim()) payee.upiId = bill.payee.upiId.trim();
  if (payer) payee.personId = payer.id;

  return {
    merchant: bill.merchant.trim() || undefined,
    people: bill.people,
    items: bill.items.map((it) => ({ ...it, name: it.name.trim() })),
    charges: bill.charges.map((c) => ({ ...c, label: c.label.trim() || undefined })),
    totalPaise: bill.totalPaise ?? undefined,
    payee,
    options: { tipMode: bill.options?.tipMode ?? 'proportional' },
  };
}

// ---- draft saving (Phase 6.3): a refresh or closed tab doesn't lose the bill ----

const DRAFT_KEY = 'billsplit:draft';

export function loadDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY));
    if (!saved?.bill || !Array.isArray(saved.bill.items)) return null;
    return { bill: billReducer(initialBill, { type: 'load', bill: saved.bill }), step: saved.step };
  } catch {
    return null; // nothing saved, broken JSON, or storage blocked
  }
}

export function saveDraft(bill, step) {
  try {
    if (bill.items.length === 0 && bill.people.length === 0 && !bill.merchant) {
      localStorage.removeItem(DRAFT_KEY);
    } else {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ bill, step }));
    }
  } catch {
    /* storage full or blocked: the app still works, it just won't remember */
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}
