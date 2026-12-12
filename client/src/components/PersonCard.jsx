import { useState } from 'react';
import { formatRupees } from '../lib/money.js';

/**
 * One person's share: breakdown, and how to pay (UPI button, QR, message).
 * `children` is shown at the bottom (group mode puts the "I've paid" button there).
 */
export function PersonCard({ person, payerName = 'the payer', highlight = false, defaultOpen = false, children }) {
  const { payment } = person;
  const paid = person.paidPaise ?? 0;
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(payment.shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this message:', payment.shareText);
    }
  }

  return (
    <article className={`card person ${highlight ? 'person--me' : ''}`}>
      <header className="person__head">
        <h2>{person.name}</h2>
        <strong className="person__total">{formatRupees(person.totalPaise)}</strong>
      </header>

      <details className="person__details" open={defaultOpen}>
        <summary>Breakdown</summary>
        <ul className="breakdown">
          {person.items.map((it) => (
            <li key={it.itemId}>
              <span>
                {it.name}
                {it.sharedWith > 1 && <span className="muted"> (shared by {it.sharedWith})</span>}
              </span>
              <span>{formatRupees(it.sharePaise)}</span>
            </li>
          ))}
          <li className="breakdown__sub">
            <span>Subtotal</span>
            <span>{formatRupees(person.subtotalPaise)}</span>
          </li>
          {person.charges.map((c) => (
            <li key={c.chargeId}>
              <span className="muted">{c.label}</span>
              <span>{formatRupees(c.amountPaise)}</span>
            </li>
          ))}
        </ul>
      </details>

      {payment.status === 'payee' && <p className="ok">Paid the bill: collects from everyone.</p>}
      {payment.status === 'nothing-to-pay' && <p className="muted">Nothing to pay.</p>}
      {payment.status === 'settled' && <p className="ok">✓ Paid {formatRupees(paid)}: all settled.</p>}

      {paid > 0 && (payment.status === 'pay' || payment.status === 'no-upi-id') && (
        <p className="warn">
          Your share changed after you paid. You paid {formatRupees(paid)} and your share is now{' '}
          {formatRupees(person.totalPaise)}, so <b>{formatRupees(person.duePaise)} more</b> is due.
        </p>
      )}
      {payment.status === 'refund' && (
        <p className="refund">
          Your share went down after you paid. You paid {formatRupees(paid)} and your share is now{' '}
          {formatRupees(person.totalPaise)}, so <b>{payerName} gives you back ₹{payment.refundAmount}</b>.
        </p>
      )}

      {payment.status === 'no-upi-id' && (
        <p className="warn">The payer hasn't added a UPI ID yet, so there's no payment link.</p>
      )}

      {payment.status === 'pay' && (
        <div className="pay">
          <img
            className="pay__qr"
            src={payment.qr}
            alt={`UPI QR code for ${person.name}: ${payment.amount} rupees`}
            width="180"
            height="180"
          />
          <div className="pay__actions">
            <a className="btn" href={payment.upiLink}>
              Pay ₹{payment.amount}{payment.topUp ? ' more' : ''} via UPI
            </a>
            <button type="button" className="btn btn--ghost" onClick={copy}>
              {copied ? 'Copied ✓' : 'Copy message'}
            </button>
            <a
              className="btn btn--ghost"
              href={`https://wa.me/?text=${encodeURIComponent(payment.shareText)}`}
              target="_blank"
              rel="noreferrer"
            >
              Share on WhatsApp
            </a>
            <p className="hint">On a laptop, scan the QR code with any UPI app.</p>
          </div>
        </div>
      )}

      {children}
    </article>
  );
}
