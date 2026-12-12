import { Router } from 'express';
import { Bill, LIMITS } from '../models/Bill.model.js';
import { UPI_ID_REGEX } from '../models/bill.js';
import { buildSplitResponse } from '../split/splitResponse.js';
import { broadcastBill, SHARE_ID_REGEX } from '../realtime.js';
import { randomToken, hashToken, tokenMatches } from '../utils/tokens.js';
import { HttpError, asyncRoute } from '../utils/httpError.js';

/**
 * GROUP MODE: one person creates the bill, shares a link, and everyone
 * picks their own items from their own phone.
 *
 *   POST   /api/bills                          create, returns { shareId, adminToken, bill }
 *   GET    /api/bills/:shareId                 the bill
 *   GET    /api/bills/:shareId/split           who owes what, with UPI links and QR codes
 *   POST   /api/bills/:shareId/people          join: { name }
 *   POST   /api/bills/:shareId/claims          { itemId, personId, claimed: true|false }
 *   POST   /api/bills/:shareId/paid            { personId, paid: true|false }
 *   PATCH  /api/bills/:shareId                 ADMIN: { locked?, merchant?, payee? }
 *   DELETE /api/bills/:shareId/people/:id      ADMIN: remove a person
 *
 * WHO CAN DO WHAT
 *   Anyone with the link can join, claim and mark paid. It's a link you
 *   send to friends, like a Google Doc set to "anyone with the link".
 *   Only the creator (who holds the admin token, sent in the X-Admin-Token
 *   header) can lock the bill, change the payer or remove people.
 *
 * TWO PEOPLE TAPPING AT ONCE
 *   Claims use MongoDB's atomic $addToSet / $pull on just that one item,
 *   NOT "read the bill, change it, save it all back". So if Priya and Amit
 *   tap at the same moment, both taps are kept; neither overwrites the other.
 */
export const billsRouter = Router();

const ID_REGEX = /^[\w-]{1,40}$/;
const KEEP_DAYS = Number(process.env.SHARED_BILL_DAYS ?? 30);

// ---- helpers --------------------------------------------------------------

/** The bill as the outside world sees it: never includes the admin token hash. */
function toPublic(doc) {
  const b = doc.toObject();
  return {
    shareId: b.shareId,
    merchant: b.merchant ?? '',
    date: b.date,
    people: b.people.map(({ id, name, paidPaise }) => ({ id, name, paidPaise: paidPaise ?? 0 })),
    items: b.items,
    charges: b.charges,
    totalPaise: b.totalPaise ?? null,
    payee: { name: b.payee?.name ?? '', upiId: b.payee?.upiId ?? '', personId: b.payee?.personId ?? '' },
    options: { tipMode: b.options?.tipMode ?? 'proportional' },
    locked: Boolean(b.locked),
    expiresAt: b.expiresAt,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

function checkShareId(shareId) {
  if (!SHARE_ID_REGEX.test(shareId)) throw new HttpError(404, 'Bill not found');
}

async function findBill(shareId, { withAdmin = false } = {}) {
  checkShareId(shareId);
  const q = Bill.findOne({ shareId });
  if (withAdmin) q.select('+adminTokenHash');
  const doc = await q;
  if (!doc) throw new HttpError(404, 'Bill not found');
  return doc;
}

function requireAdmin(doc, req) {
  if (!tokenMatches(req.get('X-Admin-Token'), doc.adminTokenHash)) {
    throw new HttpError(403, 'Only the person who created this bill can do that');
  }
}

/** Saves a change, then tells everyone viewing the bill. */
function sendAndBroadcast(res, doc, status = 200, extra = {}) {
  const bill = toPublic(doc);
  broadcastBill(bill.shareId, bill);
  res.status(status).json({ ...extra, bill });
}

const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Takes only the fields we allow from the request (never shareId, locked, tokens...). */
function cleanNewBill(input) {
  if (!input || typeof input !== 'object') throw new HttpError(400, 'Bill is missing');
  const list = (v) => (Array.isArray(v) ? v : []);

  const people = list(input.people).map((p) => ({ id: String(p?.id ?? ''), name: String(p?.name ?? '') }));
  const items = list(input.items).map((it) => ({
    id: String(it?.id ?? ''),
    name: it?.name,
    qty: it?.qty,
    pricePaise: it?.pricePaise,
    claimedBy: list(it?.claimedBy).map(String),
  }));
  const charges = list(input.charges).map((c) => ({
    id: String(c?.id ?? ''),
    type: c?.type,
    label: c?.label,
    amountPaise: c?.amountPaise,
  }));

  if (items.length === 0) throw new HttpError(400, 'Add at least one item');
  for (const [what, arr] of [['person', people], ['item', items], ['charge', charges]]) {
    const ids = new Set();
    for (const x of arr) {
      if (!ID_REGEX.test(x.id)) throw new HttpError(400, `Every ${what} needs a valid id`);
      if (ids.has(x.id)) throw new HttpError(400, `Duplicate ${what} id "${x.id}"`);
      ids.add(x.id);
    }
  }
  for (let i = 0; i < people.length; i++) {
    if (people.slice(0, i).some((p) => sameName(p.name, people[i].name))) {
      throw new HttpError(400, `"${people[i].name}" is listed twice`);
    }
  }

  const personIds = new Set(people.map((p) => p.id));
  for (const it of items) it.claimedBy = [...new Set(it.claimedBy)].filter((id) => personIds.has(id));

  const payee = input.payee ?? {};
  return {
    merchant: input.merchant,
    date: input.date,
    people,
    items,
    charges,
    totalPaise: Number.isSafeInteger(input.totalPaise) ? input.totalPaise : undefined,
    payee: {
      name: typeof payee.name === 'string' ? payee.name : undefined,
      upiId: typeof payee.upiId === 'string' && payee.upiId.trim() ? payee.upiId.trim() : undefined,
      personId: personIds.has(payee.personId) ? payee.personId : undefined,
    },
    options: { tipMode: input.options?.tipMode === 'equal' ? 'equal' : 'proportional' },
  };
}

// ---- routes ---------------------------------------------------------------

billsRouter.post('/', asyncRoute(async (req, res) => {
  const data = cleanNewBill(req.body?.bill);
  const adminToken = randomToken(24);

  // A shareId clash is practically impossible, but try again just in case.
  for (let attempt = 0; ; attempt++) {
    try {
      const doc = await Bill.create({
        ...data,
        shareId: randomToken(8),
        adminTokenHash: hashToken(adminToken),
        locked: false,
        expiresAt: new Date(Date.now() + KEEP_DAYS * 24 * 60 * 60 * 1000),
      });
      const bill = toPublic(doc);
      return res.status(201).json({ shareId: bill.shareId, adminToken, bill });
    } catch (err) {
      if (err?.code === 11000 && attempt < 2) continue; // duplicate shareId
      throw err;
    }
  }
}));

billsRouter.get('/:shareId', asyncRoute(async (req, res) => {
  res.json({ bill: toPublic(await findBill(req.params.shareId)) });
}));

billsRouter.get('/:shareId/split', asyncRoute(async (req, res) => {
  const bill = toPublic(await findBill(req.params.shareId));
  if (bill.people.length === 0) {
    return res.json({ people: [], summary: null, warnings: ['Nobody has joined yet'] });
  }
  res.json(await buildSplitResponse(bill, bill.options));
}));

billsRouter.post('/:shareId/people', asyncRoute(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 50) throw new HttpError(400, 'Enter a name (up to 50 characters)');

  const doc = await findBill(req.params.shareId);
  if (doc.locked) throw new HttpError(409, 'This bill is locked');
  if (doc.people.some((p) => sameName(p.name, name))) {
    throw new HttpError(409, `"${name}" has already joined. Pick it from the list.`);
  }
  if (doc.people.length >= LIMITS.people) throw new HttpError(400, 'This bill is full');

  const person = { id: `p${randomToken(6)}`, name, paid: false };
  const updated = await Bill.findOneAndUpdate(
    { shareId: doc.shareId, locked: false, 'people.name': { $ne: name } },
    { $push: { people: person } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) throw new HttpError(409, 'Could not join, please try again');
  sendAndBroadcast(res, updated, 201, { person });
}));

billsRouter.post('/:shareId/claims', asyncRoute(async (req, res) => {
  const { itemId, personId, claimed } = req.body ?? {};
  if (typeof itemId !== 'string' || typeof personId !== 'string' || typeof claimed !== 'boolean') {
    throw new HttpError(400, 'Send { itemId, personId, claimed: true|false }');
  }
  checkShareId(req.params.shareId);

  const path = 'items.$[it].claimedBy';
  const updated = await Bill.findOneAndUpdate(
    // these conditions are checked at the same moment as the update (atomic)
    { shareId: req.params.shareId, locked: false, 'people.id': personId, 'items.id': itemId },
    claimed ? { $addToSet: { [path]: personId } } : { $pull: { [path]: personId } },
    { arrayFilters: [{ 'it.id': itemId }], returnDocument: 'after' }
  );

  if (!updated) {
    // work out which condition failed, to give a useful message
    const doc = await findBill(req.params.shareId);
    if (doc.locked) throw new HttpError(409, 'This bill is locked');
    if (!doc.people.some((p) => p.id === personId)) throw new HttpError(400, 'Unknown person');
    throw new HttpError(400, 'Unknown item');
  }
  sendAndBroadcast(res, updated);
}));

/**
 * paid: true  -> "I'm settled up": records their CURRENT share as the amount paid.
 *                Used for "I've paid", "I've paid the extra" and "Got my refund".
 *                The server works out the amount; the client never sends one.
 * paid: false -> undo: back to "paid nothing".
 * Allowed even when the bill is locked: paying happens after the claims are final.
 */
billsRouter.post('/:shareId/paid', asyncRoute(async (req, res) => {
  const { personId, paid } = req.body ?? {};
  if (typeof personId !== 'string' || typeof paid !== 'boolean') {
    throw new HttpError(400, 'Send { personId, paid: true|false }');
  }

  const doc = await findBill(req.params.shareId);
  if (!doc.people.some((p) => p.id === personId)) throw new HttpError(400, 'Unknown person');

  let amount = 0;
  if (paid) {
    const bill = toPublic(doc);
    if (bill.payee.personId === personId) throw new HttpError(400, 'The payer paid the bill, so they collect, not pay');
    const split = await buildSplitResponse(bill, bill.options);
    amount = split.people.find((p) => p.personId === personId).totalPaise;
    if (amount === 0) throw new HttpError(400, 'Nothing to pay yet: tick your items first');
  }

  const updated = await Bill.findOneAndUpdate(
    { shareId: doc.shareId, 'people.id': personId },
    { $set: { 'people.$.paidPaise': amount } },
    { returnDocument: 'after' }
  );
  if (!updated) throw new HttpError(400, 'Unknown person'); // removed at that very moment
  sendAndBroadcast(res, updated);
}));

billsRouter.patch('/:shareId', asyncRoute(async (req, res) => {
  const doc = await findBill(req.params.shareId, { withAdmin: true });
  requireAdmin(doc, req);

  const { locked, merchant, payee } = req.body ?? {};
  const set = {};
  const unset = {};

  if (locked !== undefined) {
    if (typeof locked !== 'boolean') throw new HttpError(400, 'locked must be true or false');
    set.locked = locked;
  }
  if (merchant !== undefined) set.merchant = String(merchant).slice(0, 100);

  if (payee !== undefined) {
    if (payee.upiId !== undefined) {
      const upi = String(payee.upiId).trim();
      if (upi && !UPI_ID_REGEX.test(upi)) throw new HttpError(400, 'UPI ID should look like name@bank');
      if (upi) set['payee.upiId'] = upi;
      else unset['payee.upiId'] = 1;
    }
    if (payee.personId !== undefined) {
      if (payee.personId === '' || payee.personId === null) {
        unset['payee.personId'] = 1;
      } else {
        const person = doc.people.find((p) => p.id === payee.personId);
        if (!person) throw new HttpError(400, 'Unknown person');
        set['payee.personId'] = person.id;
        set['payee.name'] = person.name;
      }
    }
    if (payee.name !== undefined && set['payee.name'] === undefined) {
      set['payee.name'] = String(payee.name).trim().slice(0, 50);
    }
  }

  const update = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  if (!Object.keys(update).length) throw new HttpError(400, 'Nothing to change');

  const updated = await Bill.findOneAndUpdate({ shareId: doc.shareId }, update, {
    returnDocument: 'after',
    runValidators: true,
  });
  sendAndBroadcast(res, updated);
}));

billsRouter.delete('/:shareId/people/:personId', asyncRoute(async (req, res) => {
  const doc = await findBill(req.params.shareId, { withAdmin: true });
  requireAdmin(doc, req);

  const { personId } = req.params;
  if (!doc.people.some((p) => p.id === personId)) throw new HttpError(404, 'Unknown person');

  // remove the person AND all their claims in one atomic update
  const update = { $pull: { people: { id: personId }, 'items.$[].claimedBy': personId } };
  if (doc.payee?.personId === personId) update.$unset = { 'payee.personId': 1 };

  const updated = await Bill.findOneAndUpdate({ shareId: doc.shareId }, update, { returnDocument: 'after' });
  sendAndBroadcast(res, updated);
}));
