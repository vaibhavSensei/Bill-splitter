/**
 * BILL DATA MODEL
 * ===============
 *
 * RULE 1: All money is stored in PAISE, as whole numbers (Rs 245.50 = 24550).
 *   Floating-point rupees cause errors like 0.1 + 0.2 = 0.30000000000000004.
 *   With whole-number paise, every sum is exact. We only convert to rupees
 *   to show amounts on screen and to build the UPI link.
 *   Every money field ends in "Paise" so this is never ambiguous.
 *
 * RULE 2: Extra charges are a LIST, not fixed fields.
 *   Real receipts show CGST and SGST as separate lines, sometimes a service
 *   charge, and sometimes a discount. A list keeps each line exactly as it
 *   appears on the receipt, so the parser (Phase 5) can fill it directly.
 *   Each charge has a "type", so the split logic knows how to divide it.
 */

/**
 * @typedef {Object} Person
 * @property {string} id    Short unique id, e.g. "p1"
 * @property {string} name  Display name, e.g. "Rahul"
 */

/**
 * @typedef {Object} Item
 * @property {string}   id          Unique id, e.g. "i1"
 * @property {string}   name        As printed on the receipt, e.g. "Paneer Butter Masala"
 * @property {number}   qty         Quantity (for display; the price already includes it)
 * @property {number}   pricePaise  LINE TOTAL in paise (qty x unit price), e.g. 2 x Rs 60 = 12000
 * @property {string[]} claimedBy   Ids of the people who shared this item. Empty = unclaimed.
 */

/**
 * @typedef {'tax' | 'service' | 'tip' | 'discount'} ChargeType
 *
 *  tax      - CGST, SGST, GST, VAT: split in proportion to each subtotal
 *  service  - service charge: split in proportion to each subtotal
 *  tip      - split in proportion (default) or equally (a setting)
 *  discount - stored as a POSITIVE amount and subtracted; split in proportion
 */

/**
 * @typedef {Object} Charge
 * @property {string}     id           e.g. "c1"
 * @property {ChargeType} type
 * @property {string}     label        As printed, e.g. "CGST @2.5%"
 * @property {number}     amountPaise  Always a positive whole number
 */

/**
 * @typedef {Object} Payee  The person who paid the restaurant and is owed money
 * @property {string} name        Shown in the UPI app, e.g. "Rahul Sharma"
 * @property {string} upiId       e.g. "rahul@okicici"
 * @property {string} [personId]  If the payer is also one of the people, their id.
 *                                They don't get a payment link (no paying yourself).
 */

/**
 * @typedef {Object} Bill
 * @property {string}   id
 * @property {string}   [merchant]    Restaurant name, if the receipt shows one
 * @property {string}   [date]        ISO date, e.g. "2026-12-11"
 * @property {Item[]}   items
 * @property {Person[]} people
 * @property {Charge[]} charges
 * @property {number}   totalPaise    The total PRINTED on the receipt. We use it to check
 *                                    that items + charges add up (catches OCR mistakes).
 * @property {Payee}    payee
 */

export const CHARGE_TYPES = Object.freeze(['tax', 'service', 'tip', 'discount']);

/**
 * UPI ID (VPA) format: handle@bank, e.g. "rahul.sharma@okicici", "9876543210@ybl".
 * The handle uses letters, digits, dot, dash and underscore; the bank part uses letters only.
 */
export const UPI_ID_REGEX = /^[\w.-]{2,256}@[a-zA-Z]{2,64}$/;

/** Rupees (number or string, e.g. "245.50") -> paise (whole number). */
export function toPaise(rupees) {
  return Math.round(Number(rupees) * 100);
}

/** Paise -> rupees string with 2 decimals, e.g. 24550 -> "245.50". */
export function toRupees(paise) {
  return (paise / 100).toFixed(2);
}
