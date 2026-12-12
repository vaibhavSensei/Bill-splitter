import mongoose from 'mongoose';
import { CHARGE_TYPES, UPI_ID_REGEX } from './bill.js';

// MongoDB schema for a Bill. It follows the shape described in bill.js.
// All money is in whole-number PAISE (see bill.js for why).
//
// People, items and charges are stored INSIDE the bill document (embedded),
// not in separate collections: they only make sense as part of one bill,
// and we always load the whole bill at once.
//
// Their ids are short strings ("p1", "i1") that we choose, so that
// item.claimedBy can refer to people simply. Mongo's own _id is turned off
// for these sub-documents.

const paise = {
  type: Number,
  required: true,
  min: 0,
  validate: { validator: Number.isInteger, message: '{PATH} must be whole paise' },
};

const personSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    // Group mode: how much this person has paid so far (or has settled at).
    // We store the AMOUNT, not just "paid yes/no", so if their share
    // changes later we can show "pay Rs 20 more" or "you get Rs 59 back".
    paidPaise: { ...paise, required: false, default: 0 },
  },
  { _id: false }
);

const itemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    qty: { type: Number, default: 1, min: 0 },
    pricePaise: paise, // line total (qty x unit price)
    claimedBy: { type: [String], default: [] }, // person ids
  },
  { _id: false }
);

const chargeSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    type: { type: String, enum: CHARGE_TYPES, required: true },
    label: { type: String, trim: true, maxlength: 100 },
    amountPaise: paise, // always positive; discounts are subtracted
  },
  { _id: false }
);

const maxLength = (n, what) => ({
  validator: (arr) => arr.length <= n,
  message: `A bill can have at most ${n} ${what}`,
});

export const LIMITS = Object.freeze({ people: 50, items: 200, charges: 20 });

const billSchema = new mongoose.Schema(
  {
    // ---- group mode (shared link) ----
    // shareId is the random part of the link (/b/<shareId>). It's long and
    // random, so nobody can guess another group's link.
    shareId: { type: String, unique: true, sparse: true },
    // Only a HASH of the creator's admin token is stored. If the database
    // ever leaked, the real tokens would still be secret.
    adminTokenHash: { type: String, select: false },
    locked: { type: Boolean, default: false }, // when locked, claims can't change
    // Shared bills are deleted automatically after a while (MongoDB TTL index):
    // nobody needs a dinner bill forever, and it keeps personal data short-lived.
    expiresAt: { type: Date, index: { expires: 0 } },

    merchant: { type: String, trim: true, maxlength: 100 },
    date: { type: String }, // ISO date as printed, e.g. "2026-12-11"
    people: { type: [personSchema], default: [], validate: maxLength(LIMITS.people, 'people') },
    items: { type: [itemSchema], default: [], validate: maxLength(LIMITS.items, 'items') },
    charges: { type: [chargeSchema], default: [], validate: maxLength(LIMITS.charges, 'charges') },
    options: {
      tipMode: { type: String, enum: ['proportional', 'equal'], default: 'proportional' },
    },
    totalPaise: { ...paise, required: false }, // printed total, used for checking
    payee: {
      name: { type: String, trim: true },
      upiId: {
        type: String,
        trim: true,
        match: [UPI_ID_REGEX, 'Invalid UPI ID'],
      },
      personId: { type: String }, // set if the payer is also one of the people
    },
  },
  { timestamps: true } // adds createdAt / updatedAt
);

export const Bill = mongoose.model('Bill', billSchema);
