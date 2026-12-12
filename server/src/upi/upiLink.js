import { UPI_ID_REGEX } from '../models/bill.js';

/**
 * Thrown for bad UPI input (status 400, so the API can return it directly).
 */
export class UpiError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UpiError';
    this.status = 400;
  }
}

const MAX_NOTE_LENGTH = 50; // many UPI apps cut off or reject longer notes
const MAX_NAME_LENGTH = 50;

/**
 * Builds a UPI payment link (NPCI "UPI deep link" format):
 *
 *   upi://pay?pa=rahul@okicici&pn=Rahul&am=293.31&cu=INR&tn=Spice%20Garden%20dinner
 *
 *   pa = payee address (UPI ID)   pn = payee name    am = amount in rupees
 *   cu = currency (always INR)    tn = transaction note
 *
 * Tapping it on a phone opens GPay, PhonePe, Paytm, BHIM and so on, with
 * everything already filled in. The person only has to enter their UPI PIN.
 *
 * DETAILS THAT MATTER
 *  - The amount is in rupees with exactly 2 decimals ("293.31", not 293.3).
 *    We start from whole paise and format with toFixed(2), so no decimal
 *    errors creep in.
 *  - The UPI ID is NOT encoded: encoding would turn "@" into "%40", and some
 *    UPI apps then can't read the address. That's safe because UPI_ID_REGEX
 *    only allows characters that need no encoding.
 *  - The name and note ARE encoded (spaces, &, = and so on would break the link).
 *    We use %20 for spaces, not "+": some apps show a "+" literally.
 *
 * @param {Object} p
 * @param {string} p.upiId        Payee UPI ID, e.g. "rahul@okicici"
 * @param {string} p.name         Payee name shown in the app
 * @param {number} p.amountPaise  Whole paise, > 0
 * @param {string} [p.note]       Optional note, e.g. "Spice Garden - your share"
 * @returns {string}
 */
export function buildUpiLink({ upiId, name, amountPaise, note } = {}) {
  const pa = String(upiId ?? '').trim();
  if (!UPI_ID_REGEX.test(pa)) {
    throw new UpiError(`"${upiId}" is not a valid UPI ID (expected something like name@bank)`);
  }

  const pn = String(name ?? '').trim().slice(0, MAX_NAME_LENGTH);
  if (!pn) throw new UpiError('Payee name is required for a UPI link');

  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new UpiError(`Amount must be a positive whole number of paise, got ${amountPaise}`);
  }

  const params = [
    `pa=${pa}`,
    `pn=${encodeURIComponent(pn)}`,
    `am=${(amountPaise / 100).toFixed(2)}`,
    'cu=INR',
  ];

  const tn = String(note ?? '').trim().slice(0, MAX_NOTE_LENGTH);
  if (tn) params.push(`tn=${encodeURIComponent(tn)}`);

  return `upi://pay?${params.join('&')}`;
}
