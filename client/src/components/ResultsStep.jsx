import { useEffect, useState } from 'react';
import { requestSplit } from '../lib/api.js';
import { toApiBill } from '../lib/billReducer.js';
import { formatRupees } from '../lib/money.js';
import { PersonCard } from './PersonCard.jsx';

/** Step 3.5: ask the server for the split, then show what each person pays. */
export function ResultsStep({ bill }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false; // StrictMode runs effects twice in dev; keep only the latest answer
    const apiBill = toApiBill(bill);
    requestSplit(apiBill, apiBill.options)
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
