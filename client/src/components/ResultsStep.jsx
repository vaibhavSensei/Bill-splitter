import { useEffect, useState } from 'react';
import { requestSplit } from '../lib/api.js';
import { toApiBill } from '../lib/billReducer.js';
import { formatRupees } from '../lib/money.js';

/** Step 3.5: ask the server for the split, then show what each person pays. */
export function ResultsStep({ bill }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false; // StrictMode runs effects twice in dev; keep only the latest answer
    requestSplit(toApiBill(bill))
      .then((data) => !ignore && setState({ status: 'done', data }))
      .catch((err) => !ignore && setState({ status: 'error', message: err.message }));
    return () => {
      ignore = true;
    };
  }, [bill, attempt]);

  if (state.status === 'loading') {
    return <p className="card muted" role="status">Working out the split…</p>;
  }

  if (state.status === 'error') {
    return (
      <div className="card" role="alert">
        <p className="error">{state.message}</p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setState({ status: 'loading' });
            setAttempt((a) => a + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  const { people, summary, warnings } = state.data;
  const payer = people.find((p) => p.payment.status === 'payee');

  return (
    <>
      {warnings.length > 0 && (
        <ul className="warn-list">
          {warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}

      <section className="card summary">
        <div>
          <span className="muted">Bill total</span>
          <strong>{formatRupees(summary.computedTotalPaise)}</strong>
        </div>
        <div>
          <span className="muted">{payer ? `${payer.name} gets back` : 'To collect'}</span>
          <strong>{formatRupees(summary.toCollectPaise)}</strong>
        </div>
      </section>

      {people.map((p) => <PersonCard key={p.personId} person={p} />)}
    </>
  );
}

function PersonCard({ person }) {
  const { payment } = person;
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
    <article className="card person">
      <header className="person__head">
        <h2>{person.name}</h2>
        <strong className="person__total">{formatRupees(person.totalPaise)}</strong>
      </header>

      <details className="person__details">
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
      {payment.status === 'no-upi-id' && (
        <p className="warn">Add the payer's UPI ID on the Bill step to get a payment link.</p>
      )}

      {payment.status === 'pay' && (
        <div className="pay">
          <img className="pay__qr" src={payment.qr} alt={`UPI QR code for ${person.name}: ${payment.amount} rupees`} width="180" height="180" />
          <div className="pay__actions">
            <a className="btn" href={payment.upiLink}>Pay ₹{payment.amount} via UPI</a>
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
    </article>
  );
}
