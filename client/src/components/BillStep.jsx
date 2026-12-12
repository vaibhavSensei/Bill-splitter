import { MoneyInput } from './MoneyInput.jsx';
import { ScanCard } from './ScanCard.jsx';
import { CHARGE_PRESETS, billSums } from '../lib/billReducer.js';
import { formatRupees } from '../lib/money.js';

const CHARGE_TYPE_LABELS = {
  tax: 'Tax',
  service: 'Service',
  tip: 'Tip',
  discount: 'Discount (−)',
};

/** Step 3.2: type in the bill (items, charges, payer's UPI ID). */
export function BillStep({ bill, dispatch }) {
  const sums = billSums(bill);
  const printed = bill.totalPaise;
  const diff = printed === null ? null : printed - sums.total;

  const hasTip = bill.charges.some((c) => c.type === 'tip');
  const tipMode = bill.options?.tipMode ?? 'proportional';

  return (
    <>
      <ScanCard
        hasItems={bill.items.length > 0}
        onImport={(receipt) => dispatch({ type: 'import-receipt', receipt })}
      />

      <section className="card">
        <label className="field">
          <span>Restaurant / place</span>
          <input
            type="text"
            placeholder="e.g. Spice Garden"
            value={bill.merchant}
            onChange={(e) => dispatch({ type: 'set', field: 'merchant', value: e.target.value })}
          />
        </label>
      </section>

      <section className="card">
        <h2>Items</h2>
        {bill.items.length === 0 && <p className="muted">No items yet. Add what's on the receipt.</p>}

        <ul className="rows">
          {bill.items.map((item) => (
            <li key={item.id} className="row row--item">
              <input
                type="text"
                className="row__name"
                placeholder="Item name"
                aria-label="Item name"
                value={item.name}
                onChange={(e) => dispatch({ type: 'update-item', id: item.id, patch: { name: e.target.value } })}
              />
              <input
                type="number"
                className="row__qty"
                min="1"
                aria-label="Quantity"
                value={item.qty}
                onChange={(e) =>
                  dispatch({ type: 'update-item', id: item.id, patch: { qty: Math.max(1, Number(e.target.value) || 1) } })
                }
              />
              <MoneyInput
                aria-label="Line total"
                value={item.pricePaise}
                onChange={(pricePaise) => dispatch({ type: 'update-item', id: item.id, patch: { pricePaise } })}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${item.name || 'item'}`}
                onClick={() => dispatch({ type: 'remove-item', id: item.id })}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <p className="hint">Price = line total (qty × unit price), as printed.</p>
        <button type="button" className="btn btn--ghost" onClick={() => dispatch({ type: 'add-item' })}>
          + Add item
        </button>
      </section>

      <section className="card">
        <h2>Tax, service, tip & discount</h2>
        <ul className="rows">
          {bill.charges.map((c) => (
            <li key={c.id} className="row row--charge">
              <select
                aria-label="Charge type"
                value={c.type}
                onChange={(e) => dispatch({ type: 'update-charge', id: c.id, patch: { type: e.target.value } })}
              >
                {Object.entries(CHARGE_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              <input
                type="text"
                className="row__name"
                placeholder="Label (e.g. CGST 2.5%)"
                aria-label="Charge label"
                value={c.label}
                onChange={(e) => dispatch({ type: 'update-charge', id: c.id, patch: { label: e.target.value } })}
              />
              <MoneyInput
                aria-label="Charge amount"
                value={c.amountPaise}
                onChange={(amountPaise) => dispatch({ type: 'update-charge', id: c.id, patch: { amountPaise } })}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${c.label || 'charge'}`}
                onClick={() => dispatch({ type: 'remove-charge', id: c.id })}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <div className="chips">
          {CHARGE_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="chip chip--add"
              onClick={() => dispatch({ type: 'add-charge', chargeType: p.type, label: p.label })}
            >
              + {p.label}
            </button>
          ))}
        </div>
        <p className="hint">
          Tax, service charge and discounts are shared in proportion to what each person ordered.
        </p>
        {hasTip && (
          <fieldset className="radio-group">
            <legend>Split the tip</legend>
            <label>
              <input
                type="radio"
                name="tipMode"
                checked={tipMode === 'proportional'}
                onChange={() => dispatch({ type: 'set-option', key: 'tipMode', value: 'proportional' })}
              />
              By what each person ordered
            </label>
            <label>
              <input
                type="radio"
                name="tipMode"
                checked={tipMode === 'equal'}
                onChange={() => dispatch({ type: 'set-option', key: 'tipMode', value: 'equal' })}
              />
              Equally
            </label>
          </fieldset>
        )}
      </section>

      <section className="card">
        <h2>Totals</h2>
        <dl className="totals">
          <dt>Items</dt>
          <dd>{formatRupees(sums.items)}</dd>
          <dt>Charges</dt>
          <dd>{formatRupees(sums.charges)}</dd>
          <dt className="totals__grand">Calculated total</dt>
          <dd className="totals__grand">{formatRupees(sums.total)}</dd>
        </dl>
        <label className="field">
          <span>Total printed on receipt (optional, for checking)</span>
          <MoneyInput
            value={printed}
            onChange={(v) => dispatch({ type: 'set', field: 'totalPaise', value: v })}
          />
        </label>
        {diff === 0 && <p className="ok">✓ Matches the receipt</p>}
        {diff !== null && diff !== 0 && (
          <p className="warn">
            Receipt says {formatRupees(printed)}, items + charges = {formatRupees(sums.total)}
            {' '}(off by {formatRupees(Math.abs(diff))}). Check the amounts.
          </p>
        )}
      </section>

      <section className="card">
        <h2>Who gets paid?</h2>
        <label className="field">
          <span>Payer's UPI ID</span>
          <input
            type="text"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="yourname@okhdfcbank"
            value={bill.payee.upiId}
            onChange={(e) => dispatch({ type: 'set-payee', patch: { upiId: e.target.value } })}
          />
        </label>
        <p className="hint">Everyone pays this UPI ID. You'll pick who paid on the next step.</p>
      </section>
    </>
  );
}
