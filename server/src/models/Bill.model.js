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

const billSchema = new mongoose.Schema(
  {
    merchant: { type: String, trim: true, maxlength: 100 },
    date: { type: String }, // ISO date as printed, e.g. "2026-12-11"
    people: { type: [personSchema], default: [] },
    items: { type: [itemSchema], default: [] },
    charges: { type: [chargeSchema], default: [] },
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
