// Money helpers. Like the server, the app keeps all money in whole PAISE.
// Rupees only appear in input boxes and on screen.

/**
 * What the user typed -> paise, or null if it isn't a valid amount.
 * Accepts: "245", "245.5", "245.50", "1,250.00", "₹ 99", "Rs. 99"
 * Uses string maths, not parseFloat * 100, so "0.29" never becomes 28.999…
 */
export function parseRupees(text) {
  const clean = String(text ?? '')
    .replace(/₹|rs\.?|inr/gi, '')
    .replace(/[,\s]/g, '');
  if (!clean) return null;

  const m = /^(\d{1,9})(?:\.(\d{0,2}))?$/.exec(clean);
  if (!m) return null;

  const rupees = Number(m[1]);
  const paise = Number((m[2] ?? '').padEnd(2, '0'));
  return rupees * 100 + paise;
}

/** Paise -> text for an input box: 24550 -> "245.50", null -> "" */
export function paiseToInput(paise) {
  return Number.isInteger(paise) ? (paise / 100).toFixed(2) : '';
}

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Paise -> display text with Indian grouping: 10560000 -> "₹1,05,600.00" */
export function formatRupees(paise) {
  return inr.format((paise ?? 0) / 100);
}
