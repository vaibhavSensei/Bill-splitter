/**
 * RECEIPT PARSER: OCR text -> a bill (items, charges, total).
 *
 * Receipts are messy: every restaurant's POS prints differently, and OCR
 * adds its own mistakes (O for 0, l for 1, a decimal point read as a comma,
 * an item name on one line with its price on the next...).
 *
 * HOW IT WORKS
 *   1. Clean each line, and fix OCR letter/digit mix-ups INSIDE numbers only
 *      ("28O.OO" -> "280.00", but "COKE" stays "COKE").
 *   2. Find the money amounts on the line (Indian "1,05,600.00", "280,00",
 *      "Rs.", "₹", minus signs, percentages ignored).
 *   3. Label the line: ITEM, SUBTOTAL, TAX, SERVICE, TIP, DISCOUNT,
 *      ROUND_OFF, TOTAL, or IGNORE (GSTIN, phone, address, "Thank you", ...).
 *      The order of the checks matters: "Sub Total" must be checked before
 *      "Total", "Taxable amount" before "Tax", and so on.
 *   4. Stitch together item names and prices that OCR split onto two lines.
 *   5. Work out qty / rate / amount from the numbers ("2 x 60.00 120.00",
 *      "Naan 4 50.00 200.00", "1. Coke 120.00" with a serial number...).
 *   6. CHECK THE MATHS: items vs printed subtotal, items + charges vs
 *      printed total. A mismatch becomes a warning the user can see, so a
 *      misread number is caught instead of quietly charging someone wrong.
 *
 * All money comes out in whole PAISE, like the rest of the app.
 */

// ---- 1. cleaning --------------------------------------------------------

// letters OCR often confuses with digits; only replaced inside number-like tokens
const DIGIT_LOOKALIKES = { O: '0', o: '0', D: '0', Q: '0', l: '1', I: '1', i: '1', '|': '1', S: '5', s: '5', B: '8', Z: '2', z: '2', g: '9' };

const LOOKALIKE = '[0-9OoDQlIi|SsBZzg]';
// a price shape: 1-7 "digits", then . or , then exactly 2 "digits", e.g. "l8O.OO"
const PRICE_SHAPE = new RegExp(`^${LOOKALIKE}{1,7}[.,]${LOOKALIKE}{2}$`);

/** Fixes "28O.OO" -> "280.00", "l8O.OO" -> "180.00"; leaves real words alone. */
export function fixNumberTokens(line) {
  return line.replace(/(?<![A-Za-z])[0-9OoDQlIi|SsBZzg.,]+(?![A-Za-z])/g, (tok) => {
    const digits = (tok.match(/\d/g) ?? []).length;
    const letters = (tok.match(/[A-Za-z|]/g) ?? []).length;
    if (digits === 0 || letters === 0) return tok;
    // convert if it has a price shape, or is already mostly digits
    if (!PRICE_SHAPE.test(tok) && (digits < 2 || letters >= digits)) return tok;
    return tok.replace(/[OoDQlIi|SsBZzg]/g, (c) => DIGIT_LOOKALIKES[c]);
  });
}

function cleanLine(raw) {
  let s = String(raw)
    .replace(/[₹]/g, ' ') // ₹
    .replace(/\bRs\.?\s*/gi, ' ')
    .replace(/\bINR\b/gi, ' ')
    .replace(/[\t ]+/g, ' ')
    .replace(/[“”"`´]/g, '')
    .replace(/(\d)\s*[.]\s+(\d{2})\b/g, '$1.$2') // "280. 00" -> "280.00"
    .replace(/(\d) +\.(\d{2})\b/g, '$1.$2') // "280 .00" -> "280.00"
    // OCR reads a faint decimal point as ":" or ";". Times have at most 2
    // digits before the colon (21:14), prices often 3+ (120:00), so only those.
    .replace(/(\d{3,})[:;](\d{2})(?!\d)/g, '$1.$2')
    // a "₹" OCR turned into a symbol right before a price: "%4,303.46", "&295.00"
    .replace(/(^|\s)[%&=?¥€£]\s?(?=[\d,]+[.,]\d{2}(?!\d))/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  s = fixNumberTokens(s);
  return s;
}

// ---- 2. amounts ---------------------------------------------------------

const NUMBER_RE = /(-|\()?\s?(\d{1,3}(?:,\d{2,3})+|\d+)(?:([.,])(\d{1,3}))?(\))?(\s*%)?/g;

/**
 * All numbers on a line, left to right, with their position.
 * { value (rupees, number), paise (or null if it can't be money), isInt, percent, negative, index }
 */
export function findNumbers(line) {
  const out = [];
  for (const m of line.matchAll(NUMBER_RE)) {
    const [whole, neg, intPart, sep, frac, closeParen, pct] = m;
    const start = m.index + (neg ? 0 : whole.indexOf(intPart));
    // ignore digits glued to letters, e.g. "CGST2" in a word, "B12" table numbers
    const before = line[start - 1];
    const after = line[m.index + whole.length];
    if (before && /[A-Za-z]/.test(before)) continue;
    if (after && /[A-Za-z]/.test(after) && !pct) continue;

    let intDigits = intPart.replace(/,/g, '');
    let paise = null;
    let value;
    const groups = intPart.split(',');
    if (!sep && groups.length === 2 && groups[1].length === 2) {
      // "280,00": Indian grouping always ends in 3 digits, so ",00" is a decimal comma
      intDigits = groups[0];
      value = Number(`${groups[0]}.${groups[1]}`);
      paise = Number(groups[0]) * 100 + Number(groups[1]);
    } else if (sep === ',' && frac?.length === 2 && !intPart.includes(',')) {
      value = Number(`${intDigits}.${frac}`); // "280,00" -> decimal comma
      paise = Number(intDigits) * 100 + Number(frac);
    } else if (sep === ',' && frac?.length === 3) {
      value = Number(intDigits + frac); // "1,250" thousands
      paise = value * 100;
    } else if (sep === '.' || (sep === ',' && frac)) {
      value = Number(`${intDigits}.${frac}`);
      if (frac.length <= 2) paise = Number(intDigits) * 100 + Number(frac.padEnd(2, '0'));
    } else {
      value = Number(intDigits);
      paise = value * 100;
    }
    const decimalComma = !sep && groups.length === 2 && groups[1].length === 2;
    const hasDecimals = Boolean((sep && frac) || decimalComma);
    out.push({
      altPaise: hasDecimals && paise !== null ? rupeeMisreadAlt(intDigits, paise) : null,
      value,
      paise,
      isInt: !sep && !decimalComma,
      hasDecimals,
      percent: Boolean(pct),
      negative: Boolean(neg === '-' || (neg === '(' && closeParen)),
      index: start,
      end: m.index + whole.length,
    });
  }
  return out;
}

/**
 * Tesseract often reads the "₹" glued to a price as a digit: "₹538.00" comes
 * out as "3538.00" or "7538.00". For a price starting with one of those
 * look-alike digits, this is the value WITHOUT that first digit. We only use it
 * later, if it makes the receipt's maths add up (see fixRupeeMisreads).
 */
const RUPEE_LOOKALIKE_DIGITS = /^[237]/;
function rupeeMisreadAlt(intDigits, paise) {
  if (intDigits.length < 2 || !RUPEE_LOOKALIKE_DIGITS.test(intDigits) || intDigits[1] === '0') return null;
  const rest = Number(intDigits.slice(1));
  return rest * 100 + (paise % 100);
}

/** Money amounts only (percentages dropped). */
const moneyOf = (nums) => nums.filter((n) => !n.percent && n.paise !== null);

// ---- 3. labelling -------------------------------------------------------

const RULES = [
  // order matters!
  ['IGNORE', /\b(gst\s*(in|no|reg)|gstin|fssai|cin\b|pan\b|hsn|sac\b|phone|contact|ph\s*[:.]|mob(ile)?|tel\b|e-?mail|www\.|https?:|\.com\b|\.in\b)/i],
  ['IGNORE', /\b(tax\s*invoice|invoice\s*(no|#|number)|bill\s*(no|#|number)|receipt\s*(no|#)|order\s*(no|#|id)|kot|token|table|tbl|covers?|pax|guests?|steward|waiter|captain|cashier|server|operator|counter|terminal|pos\s*id)\b/i],
  ['IGNORE', /\b(thank|visit\s*again|welcome|please|have\s*a\s*nice|powered\s*by|software|e\.?\s*&\s*o\.?\s*e|original|duplicate|copy)\b/i],
  ['IGNORE', /\b(cash|card|upi|paytm|gpay|phonepe|credit|debit|tender(ed)?|change|balance\s*due|paid\s*by|payment|visa|master\s*card|rupay|txn|approval|auth)\b/i],
  ['IGNORE', /\btotal\s*(qty|quantity|items?|no\.?\s*of\s*items)\b|\b(no\.?\s*of\s*items|item\s*count)\b/i],
  ['IGNORE', /\b(date|time|dt\b)\b/i],
  // addresses: a 6-digit PIN code, or typical address words
  ['IGNORE', /(^|\D)\d{6}(?![\d.,])/],
  ['IGNORE', /\b(road|rd\.|street|st\.|nagar|lane|marg|floor|near|opp\.?|sector|plot|shop\s*no|complex|mall|colony|layout|cross|main\s*rd)\b/i],
  ['HEADER', /\b(item|description|particulars|dish)\b.*\b(qty|quantity|rate|price|amt|amount)\b/i],
  ['SUBTOTAL', /\b(sub\s*-?\s*total|gross\s*(amount|amt|total|value)?|total\s*before\s*tax|taxable\s*(amount|amt|value)|food\s*total|item\s*total|basic\s*(amount|amt))\b/i],
  ['ROUND_OFF', /\b(round(ed|ing)?\s*-?\s*(off)?|r\s*\/\s*o)\b/i],
  ['DISCOUNT', /\b(discount|disc\b|less\b|offer|promo|coupon|savings?|loyalty)\b/i],
  ['TIP', /\b(tip|gratuity)\b/i],
  ['SERVICE', /\b(service\s*(charge|chg|chrg|fee)?|s\s*\.?\s*c\s*\.?\s*@|packing|packaging|parcel|container|delivery|convenience)\b/i],
  ['TAX_TOTAL', /\btotal\s*(tax|gst|vat)\b|\b(tax|gst)\s*total\b/i],
  ['TAX', /\b(c\s*gst|s\s*gst|u\s*t?\s*gst|i\s*gst|gst|vat|cess|service\s*tax|tax)\b/i],
  ['TOTAL', /\b(grand\s*total|net\s*(amount|amt|total|payable|bill)|total\s*(amount|amt|payable|due|bill)|amount\s*(payable|due)|bill\s*(amount|total)|to\s*pay|payable)\b/i],
  ['PLAIN_TOTAL', /\b(total|tota1|totai)\b/i],
];

const STRONG_TOTAL = 'TOTAL';

function labelLine(text) {
  const letters = (text.match(/[A-Za-z]/g) ?? []).length;
  const words = text.replace(/[^A-Za-z ]/g, ' ');
  for (const [label, re] of RULES) {
    if (re.test(words) || re.test(text)) {
      // "Service" lines without an amount might be a dish name, handled later
      return label;
    }
  }
  return letters >= 2 ? 'ITEM' : 'NUMBERS';
}

// ---- 5. items -----------------------------------------------------------

const MAX_ITEM_PAISE = 10_00_000 * 100; // Rs 10 lakh: anything bigger is a misread

function cleanName(s) {
  return s
    .replace(/^[\s\-–—.:*#>]+|[\s\-–—.:*#@x×=]+$/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * One item line -> { name, qty, pricePaise } or null.
 * The LAST money number is the line total; numbers before it are qty / rate.
 */
export function parseItemLine(text) {
  let line = text;
  let qty = null;
  let rate = null;

  // leading serial number: "1. Paneer..." / "1) Paneer..."
  line = line.replace(/^\s*\d{1,2}\s*[.)]\s+(?=[A-Za-z])/, '');

  // leading "2 x Masala Dosa ..." : the qty comes first
  const leadingQty = /^\s*(\d{1,3})\s*[x×*]\s+(?=[A-Za-z])/i.exec(line);
  if (leadingQty) {
    qty = Number(leadingQty[1]);
    line = line.slice(leadingQty[0].length);
  }

  // "2 x 60.00" / "2x60" / "2 * 60" anywhere
  const times = /(\d{1,3})\s*[x×*]\s*(\d+(?:[.,]\d{1,2})?)/i.exec(line);
  if (times && qty === null) {
    qty = Number(times[1]);
    rate = Number(times[2].replace(',', '.'));
  }

  const nums = findNumbers(line).filter((n) => !n.percent);
  const money = moneyOf(nums);
  if (money.length === 0) return null;

  const last = money[money.length - 1];
  if (last.negative || last.paise <= 0 || last.paise > MAX_ITEM_PAISE) return null;

  // the name is the text before the first number that comes after the letters
  let firstLetter = line.search(/[A-Za-z]/);
  if (firstLetter === -1) return null;
  while (firstLetter > 0 && /\S/.test(line[firstLetter - 1])) firstLetter--; // keep "7UP" whole
  const afterName = nums.filter((n) => n.index > firstLetter);
  const nameEnd = afterName.length ? afterName[0].index : last.index;
  let name = cleanName(line.slice(firstLetter, nameEnd).replace(/\s*[x×*]\s*$/i, ''));

  // leading qty: "2 Butter Naan 200.00"
  const before = nums.filter((n) => n.index < firstLetter);
  const middle = afterName.filter((n) => n !== last);

  if (qty === null && middle.length >= 2) {
    // "... qty rate amount" (or "rate qty amount")
    const [a, b] = middle.slice(-2);
    if (a.isInt && approx(a.value * b.value, last.value)) [qty, rate] = [a.value, b.value];
    else if (b.isInt && approx(a.value * b.value, last.value)) [qty, rate] = [b.value, a.value];
    else if (a.isInt || (a.hasDecimals && Number.isInteger(a.value) && a.value <= 99)) qty = a.value;
  } else if (qty === null && middle.length === 1) {
    const a = middle[0];
    if ((a.isInt || Number.isInteger(a.value)) && a.value > 0 && a.value <= 99 && a.value * 100 <= last.paise) {
      if (!a.hasDecimals || approx(a.value, Math.round(a.value))) {
        // "Naan 4 200.00" -> qty 4; but "Coke 60.00 120.00" -> rate 60, qty 2
        if (a.hasDecimals && a.value >= 10 && Number.isInteger(last.value / a.value)) {
          rate = a.value;
          qty = last.value / a.value;
        } else {
          qty = a.value;
        }
      }
    } else if (a.hasDecimals && a.value > 0 && Number.isInteger(Math.round((last.value / a.value) * 100) / 100)) {
      rate = a.value;
      qty = Math.round(last.value / a.value);
    }
  }
  if (qty === null && before.length === 1 && before[0].isInt && before[0].value > 0 && before[0].value <= 99) {
    qty = before[0].value;
  }

  // a qty glued to the name end: "Butter Naan x4"
  const glued = /\s[x×]\s?(\d{1,2})$/i.exec(name);
  if (glued && qty === null) {
    qty = Number(glued[1]);
    name = cleanName(name.slice(0, glued.index));
  }

  if ((name.match(/[A-Za-z]/g) ?? []).length < 2) return null;
  return { name: tidyCase(name), qty: qty && qty > 0 ? qty : 1, pricePaise: last.paise, altPaise: last.altPaise, ratePaise: rate ? Math.round(rate * 100) : null };
}

const approx = (a, b) => Math.abs(a - b) <= Math.max(1, b * 0.01);

const KEEP_UPPER = /\b(Cgst|Sgst|Igst|Ugst|Utgst|Gst|Vat|Cess|Sc|Kot|Bbq|Ac)\b/g;

/** "PANEER BUTTER MASALA" -> "Paneer Butter Masala", keeping CGST, GST... in capitals. */
export function tidyCase(s) {
  const letters = s.replace(/[^A-Za-z]/g, '');
  if (letters.length < 3 || letters !== letters.toUpperCase()) return s;
  return s
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .replace(KEEP_UPPER, (w) => w.toUpperCase());
}

// ---- date / merchant ----------------------------------------------------

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

export function findDate(lines) {
  for (const l of lines) {
    let m = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/.exec(l);
    if (m) {
      const iso = toIso(+m[3], +m[2], +m[1]);
      if (iso) return iso;
    }
    m = /\b(\d{1,2})[\s-]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]*(\d{2,4})\b/i.exec(l);
    if (m) {
      const iso = toIso(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
      if (iso) return iso;
    }
  }
  return undefined;
}

function toIso(y, mo, d) {
  if (y < 100) y += 2000;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCDate() !== d) return null; // 31/02 etc.
  return date.toISOString().slice(0, 10);
}

// ---- helpers for the main parser ------------------------------------------

const CURRENCY_RE = /₹|\bRs\b|\bINR\b/i;

// words that start a new menu section rather than finish a wrapped dish name
const SECTION_WORDS = /^(starters?|appetizers?|soups?|salads?|mains?|main\s*course|breads?|rice|desserts?|beverages?|drinks?|mocktails?|cocktails?|bar|food|snacks?|sides?|extras?|combos?)$/i;

/** "Masala" under "1 x Paneer Butter 295.00": a short, letters-only line. */
function isNameContinuation(text) {
  const t = text.trim();
  if (!/^[A-Za-z][A-Za-z '&().-]{1,24}$/.test(t)) return false;
  if (t.split(/\s+/).length > 3) return false;
  return !SECTION_WORDS.test(t);
}

/**
 * Undo "₹ read as a digit", using the receipt's own maths.
 *
 * Every amount that starts with 2/3/7 (and had no real ₹ on its line) has an
 * alternative value without that digit ("3538.00" -> "538.00"). If the
 * receipt doesn't add up as read, we look for the SMALLEST set of amounts to
 * switch so that items = subtotal and items + charges = total. Only a set that
 * makes everything agree is used, so a correct receipt is never touched.
 *
 * Charges, subtotal and total are few, so we try every combination of them;
 * for the items (there can be many) it's a subset-sum: which items' "drops"
 * (3538 - 538 = 3000) add up to exactly the gap.
 *
 * @returns null, or { items: [index], charges: [index], subtotal: bool, total: bool }
 */
export function findRupeeMisreads({ items, charges, subtotalPaise, subtotalAlt, totalPaise, totalAlt }) {
  if (subtotalPaise === null && totalPaise === null) return null;
  const signed = (c, v) => (c.type === 'discount' ? -v : v);
  const itemsSum = items.reduce((s, it) => s + it.pricePaise, 0);
  const chargesSum = charges.reduce((s, c) => s + signed(c, c.amountPaise), 0);
  const subOk = subtotalPaise === null || Math.abs(subtotalPaise - itemsSum) <= 100;
  const totOk = totalPaise === null || Math.abs(totalPaise - itemsSum - chargesSum) < 100;
  if (subOk && totOk) return null;

  const options = (v, alt) => (v === null ? [null] : alt != null ? [{ v, flip: false }, { v: alt, flip: true }] : [{ v, flip: false }]);
  const subOptions = options(subtotalPaise, subtotalAlt);
  const totOptions = options(totalPaise, totalAlt);
  const altCharges = charges.map((c, k) => k).filter((k) => charges[k].altPaise != null).slice(0, 8);

  // subset sums of the items' drops, fewest switched items per sum
  const drops = items.map((it, k) => [k, it.altPaise != null ? it.pricePaise - it.altPaise : 0]).filter(([, d]) => d > 0);
  let reach = new Map([[0, []]]);
  for (const [k, d] of drops) {
    const next = new Map(reach);
    for (const [sum, picks] of reach) {
      const s = sum + d;
      const have = next.get(s);
      if (!have || have.length > picks.length + 1) next.set(s, [...picks, k]);
    }
    reach = next;
    if (reach.size > 200_000) return null; // too many items to search, give up safely
  }
  /** fewest items to switch so the items add up to target (within tol paise) */
  const itemsFor = (target, tol) => {
    let best = null;
    for (const [sum, picks] of reach) {
      const gap = Math.abs(itemsSum - sum - target);
      if (gap > tol) continue;
      if (!best || picks.length < best.picks.length || (picks.length === best.picks.length && gap < best.gap)) best = { picks, gap };
    }
    return best;
  };

  let best = null;
  for (let mask = 0; mask < 1 << altCharges.length; mask++) {
    const flippedCharges = altCharges.filter((_, b) => mask & (1 << b));
    const cSum = charges.reduce((s, c, k) => s + signed(c, flippedCharges.includes(k) ? c.altPaise : c.amountPaise), 0);
    for (const sub of subOptions) {
      for (const tot of totOptions) {
        if (sub && tot && Math.abs(sub.v + cSum - tot.v) >= 100) continue;
        const found = sub ? itemsFor(sub.v, 100) : itemsFor(tot.v - cSum, 99);
        if (!found) continue;
        const flips = found.picks.length + flippedCharges.length + (sub?.flip ? 1 : 0) + (tot?.flip ? 1 : 0);
        if (flips === 0) continue;
        if (!best || flips < best.flips || (flips === best.flips && found.gap < best.gap)) {
          best = { flips, gap: found.gap, items: found.picks, charges: flippedCharges, subtotal: Boolean(sub?.flip), total: Boolean(tot?.flip) };
        }
      }
    }
  }
  return best && { items: best.items, charges: best.charges, subtotal: best.subtotal, total: best.total };
}

// ---- main ---------------------------------------------------------------

/**
 * @param {string} text  OCR output
 * @returns {{
 *   merchant?: string, date?: string,
 *   items: Array<{id, name, qty, pricePaise, claimedBy: []}>,
 *   charges: Array<{id, type, label, amountPaise}>,
 *   totalPaise: number|null, subtotalPaise: number|null,
 *   warnings: string[],
 *   lines: Array<{ text: string, label: string }>   // for the "show raw text" debug view
 * }}
 */
export function parseReceipt(text) {
  const rawLines = String(text ?? '').split(/\r?\n/);
  const cleaned = rawLines
    .map((raw) => ({ text: cleanLine(raw), hasCurrency: CURRENCY_RE.test(raw) }))
    .filter((l) => l.text && /[A-Za-z0-9]/.test(l.text));
  const lines = cleaned.map((l) => l.text);

  // label every line first (decisions below need to look ahead)
  const rows = cleaned.map(({ text: t, hasCurrency }) => {
    let nums = findNumbers(t);
    // a real ₹ / Rs was read on this line, so its digits aren't a misread ₹
    if (hasCurrency) nums = nums.map((n) => ({ ...n, altPaise: null }));
    return { text: t, label: labelLine(t), nums, money: moneyOf(nums), hasCurrency };
  });

  // 4. join "name" lines with a following "numbers only" line.
  //    A name line may start with a serial number ("1. CHICKEN TIKKA"), so we
  //    only look at numbers AFTER the first letter.
  const firstLetterAt = (t) => t.search(/[A-Za-z]/);
  for (let i = 0; i < rows.length - 1; i++) {
    const r = rows[i];
    const next = rows[i + 1];
    const priceAfterName = r.money.some((n) => n.index > firstLetterAt(r.text));
    if (r.label === 'ITEM' && !priceAfterName && next.label === 'NUMBERS' && next.money.length > 0) {
      r.text = `${r.text} ${next.text}`;
      r.nums = findNumbers(r.text);
      r.hasCurrency ||= next.hasCurrency;
      if (r.hasCurrency) r.nums = r.nums.map((n) => ({ ...n, altPaise: null }));
      r.money = moneyOf(r.nums);
      next.label = 'MERGED';
    }
  }

  // a plain "Total" followed later by taxes/charges is really a subtotal
  const chargeLabels = new Set(['TAX', 'SERVICE', 'TIP', 'DISCOUNT', 'ROUND_OFF', 'TAX_TOTAL']);
  rows.forEach((r, i) => {
    if (r.label !== 'PLAIN_TOTAL') return;
    const chargesAfter = rows.slice(i + 1).some((x) => chargeLabels.has(x.label) && x.money.length > 0);
    r.label = chargesAfter ? 'SUBTOTAL' : STRONG_TOTAL;
  });

  // the final total = the LAST total line that has an amount
  let totalIndex = -1;
  rows.forEach((r, i) => {
    if (r.label === STRONG_TOTAL && r.money.length > 0) totalIndex = i;
  });

  const items = [];
  const charges = [];
  let subtotalPaise = null;
  let taxTotalPaise = null;
  let merchant;
  let seenItem = false;
  let lastItemRow = -1;
  let subtotalAlt = null;
  const warnings = [];

  rows.forEach((r, i) => {
    const amount = r.money.length ? r.money[r.money.length - 1] : null;
    const label = r.text.replace(/[\d.,%@()₹-]+\s*$/g, '').replace(/[\s:]+$/, '').replace(/\s{2,}/g, ' ').trim() || r.label;

    switch (r.label) {
      case 'ITEM': {
        if (totalIndex !== -1 && i > totalIndex) {
          r.label = 'IGNORE'; // after the grand total: payment info, footer...
          return;
        }
        const item = r.money.length ? parseItemLine(r.text) : null;
        if (item) {
          if (r.hasCurrency) item.altPaise = null;
          items.push(item);
          seenItem = true;
          lastItemRow = i;
        } else if (lastItemRow >= 0 && lastItemRow === i - 1 && isNameContinuation(r.text)) {
          // "1 x Paneer Butter 295.00" / "Masala": a long name wrapped onto the next line
          items[items.length - 1].name += ` ${tidyCase(r.text)}`;
          r.label = 'ITEM_CONT';
        } else if (!seenItem && !merchant && /[A-Za-z]{3}/.test(r.text) && i < 6) {
          merchant = tidyCase(cleanName(r.text));
          r.label = 'MERCHANT';
        } else {
          r.label = 'IGNORE';
        }
        return;
      }
      case 'SUBTOTAL':
        if (amount) {
          subtotalPaise = amount.paise;
          subtotalAlt = amount.altPaise;
        }
        return;
      case 'TOTAL':
        return;
      case 'TAX_TOTAL':
        if (amount) taxTotalPaise = amount.paise;
        return;
      case 'TAX':
      case 'SERVICE':
      case 'TIP':
      case 'DISCOUNT':
      case 'ROUND_OFF': {
        if (!amount || amount.paise === 0) return;
        if (totalIndex !== -1 && i > totalIndex) return; // GST summary table below the total
        let type = { TAX: 'tax', SERVICE: 'service', TIP: 'tip', DISCOUNT: 'discount' }[r.label];
        let label2 = tidyCase(label);
        if (r.label === 'ROUND_OFF') {
          // round-off can go either way; a negative one works like a tiny discount
          type = amount.negative || /-\s*\d/.test(r.text) ? 'discount' : 'service';
          label2 = 'Round off';
        }
        // the same tax line printed twice (body + summary): keep one
        if (charges.some((c) => c.label === label2 && c.amountPaise === amount.paise)) return;
        charges.push({ type, label: label2, amountPaise: amount.paise, altPaise: amount.altPaise });
        return;
      }
      default:
    }
  });

  // if the receipt prints only a "Total tax" line, use it
  if (taxTotalPaise && !charges.some((c) => c.type === 'tax')) {
    charges.push({ type: 'tax', label: 'Tax', amountPaise: taxTotalPaise });
  }

  const totalAmount = totalIndex === -1 ? null : rows[totalIndex].money.at(-1);
  let totalPaise = totalAmount ? totalAmount.paise : null;
  const fmt = (p) => `₹${(p / 100).toFixed(2)}`;

  // ---- "₹" read as a digit? fix it only if that makes the maths agree ----
  const misread = findRupeeMisreads({ items, charges, subtotalPaise, subtotalAlt, totalPaise, totalAlt: totalAmount?.altPaise ?? null });
  if (misread) {
    const changed = [];
    const swap = (from, to) => (changed.push([from, to]), to);
    misread.items.forEach((k) => (items[k].pricePaise = swap(items[k].pricePaise, items[k].altPaise)));
    misread.charges.forEach((k) => (charges[k].amountPaise = swap(charges[k].amountPaise, charges[k].altPaise)));
    if (misread.subtotal) subtotalPaise = swap(subtotalPaise, subtotalAlt);
    if (misread.total) totalPaise = swap(totalPaise, totalAmount.altPaise);
    const [from, to] = changed[0];
    warnings.push(
      `The ₹ sign was read as a digit on ${changed.length} amount${changed.length > 1 ? 's' : ''} ` +
        `(e.g. ${fmt(to)} read as ${(from / 100).toFixed(2)}). Fixed them so the totals add up; please check.`
    );
  }

  // ---- 6. check the maths ----
  const itemsSum = items.reduce((s, it) => s + it.pricePaise, 0);
  const chargesSum = () =>
    charges.reduce((s, c) => s + (c.type === 'discount' ? -c.amountPaise : c.amountPaise), 0);

  if (items.length === 0) {
    warnings.push("Couldn't find any items. Try a sharper, flatter photo, or type them in.");
  }
  if (subtotalPaise !== null && items.length && Math.abs(subtotalPaise - itemsSum) > 100) {
    warnings.push(
      `The items add up to ${fmt(itemsSum)}, but the receipt's subtotal is ${fmt(subtotalPaise)}. ` +
        'An item may be missing or misread.'
    );
  }
  if (totalPaise === null) {
    warnings.push("Couldn't find the total on the receipt, so the amounts can't be checked against it.");
  } else if (items.length) {
    let diff = totalPaise - (itemsSum + chargesSum());
    // a small gap with no round-off line printed: the POS rounded silently
    if (diff !== 0 && Math.abs(diff) < 100 && !charges.some((c) => c.label === 'Round off')) {
      charges.push({ type: diff > 0 ? 'service' : 'discount', label: 'Round off', amountPaise: Math.abs(diff) });
      warnings.push(`Added a round off of ${fmt(Math.abs(diff))} so the total matches the receipt.`);
      diff = 0;
    }
    if (diff !== 0) {
      warnings.push(
        `Items and charges add up to ${fmt(itemsSum + chargesSum())}, but the receipt total is ${fmt(totalPaise)} ` +
          `(off by ${fmt(Math.abs(diff))}). Check the highlighted amounts.`
      );
    }
  }

  return {
    merchant,
    date: findDate(lines),
    items: items.map((it, k) => ({
      id: `i${k + 1}`,
      name: it.name,
      qty: it.qty,
      pricePaise: it.pricePaise,
      claimedBy: [],
    })),
    charges: charges.map(({ type, label, amountPaise }, k) => ({ id: `c${k + 1}`, type, label, amountPaise })),
    totalPaise,
    subtotalPaise,
    warnings,
    lines: rows.map((r) => ({ text: r.text, label: r.label })),
  };
}
