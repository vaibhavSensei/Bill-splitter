import { useState } from 'react';
import { formatRupees } from '../lib/money.js';

/**
 * Step 3.4: pick a person, then tap the items they had.
 * Tapping again un-claims. An item can belong to several people (shared).
 */
export function ClaimStep({ bill, dispatch }) {
  const [activeId, setActiveId] = useState(bill.people[0]?.id ?? null);
  const nameOf = Object.fromEntries(bill.people.map((p) => [p.id, p.name]));
  const unclaimed = bill.items.filter((it) => it.claimedBy.length === 0);
  const active = bill.people.find((p) => p.id === activeId);

  return (
    <>
      <section className="card card--sticky">
        <h2>Who's choosing?</h2>
        <div className="chips">
          {bill.people.map((p) => {
            const count = bill.items.filter((it) => it.claimedBy.includes(p.id)).length;
            return (
              <button
                key={p.id}
                type="button"
                className={`chip chip--select ${p.id === activeId ? 'is-active' : ''}`}
                aria-pressed={p.id === activeId}
                onClick={() => setActiveId(p.id)}
              >
                {p.name} <span className="chip__count">{count}</span>
              </button>
            );
          })}
        </div>
        {active && <p className="hint">Tap the items <b>{active.name}</b> had.</p>}
      </section>

      <section className="card">
        <ul className="claim-list">
          {bill.items.map((item) => {
            const mine = item.claimedBy.includes(activeId);
            const n = item.claimedBy.length;
            return (
              <li key={item.id} className={`claim ${mine ? 'is-mine' : ''} ${n === 0 ? 'is-unclaimed' : ''}`}>
                <button
                  type="button"
                  className="claim__main"
                  aria-pressed={mine}
                  disabled={!activeId}
                  onClick={() => dispatch({ type: 'toggle-claim', itemId: item.id, personId: activeId })}
                >
                  <span className="claim__check" aria-hidden="true">{mine ? '✓' : ''}</span>
                  <span className="claim__name">
                    {item.qty > 1 && <span className="muted">{item.qty} × </span>}
                    {item.name}
                  </span>
                  <span className="claim__price">{formatRupees(item.pricePaise)}</span>
                </button>
                <div className="claim__who">
                  {n === 0 ? (
                    <span className="warn-text">Nobody yet</span>
                  ) : (
                    <span className="muted">
                      {item.claimedBy.map((pid) => nameOf[pid]).join(', ')}
                      {n > 1 && ` · ${formatRupees(Math.round(item.pricePaise / n))} each`}
                    </span>
                  )}
                  <span className="claim__actions">
                    {n !== bill.people.length && (
                      <button type="button" className="link-btn" onClick={() => dispatch({ type: 'claim-all', itemId: item.id })}>
                        Everyone
                      </button>
                    )}
                    {n > 0 && (
                      <button type="button" className="link-btn" onClick={() => dispatch({ type: 'clear-claims', itemId: item.id })}>
                        Clear
                      </button>
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {unclaimed.length > 0 && (
        <p className="warn">
          {unclaimed.length} item{unclaimed.length > 1 ? 's' : ''} not claimed yet
          ({unclaimed.map((it) => it.name).join(', ')}). If you continue, they're split among everyone.
        </p>
      )}
    </>
  );
}
