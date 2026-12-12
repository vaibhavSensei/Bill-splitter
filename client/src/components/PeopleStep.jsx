import { useState } from 'react';
import { ShareGroupCard } from './ShareGroupCard.jsx';

/** Step 3.3: add the people at the table, and say who paid. */
export function PeopleStep({ bill, dispatch }) {
  const [name, setName] = useState('');
  const duplicate = bill.people.some((p) => p.name.toLowerCase() === name.trim().toLowerCase());

  function add(e) {
    e.preventDefault();
    if (!name.trim() || duplicate) return;
    dispatch({ type: 'add-person', name });
    setName('');
  }

  return (
    <>
      <ShareGroupCard bill={bill} />

      <section className="card">
        <h2>Who was there?</h2>
        <form className="add-person" onSubmit={add}>
          <input
            type="text"
            placeholder="Name"
            aria-label="Person's name"
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
          <button type="submit" className="btn" disabled={!name.trim() || duplicate}>
            Add
          </button>
        </form>
        {duplicate && <p className="warn">{name.trim()} is already added.</p>}

        <div className="chips">
          {bill.people.map((p) => (
            <span key={p.id} className="chip chip--person">
              {p.name}
              <button
                type="button"
                aria-label={`Remove ${p.name}`}
                onClick={() => dispatch({ type: 'remove-person', id: p.id })}
              >
                ×
              </button>
            </span>
          ))}
        </div>
        {bill.people.length === 0 && <p className="muted">Add everyone, including yourself.</p>}
      </section>

      {bill.people.length > 0 && (
        <section className="card">
          <h2>Who paid the bill?</h2>
          <p className="hint">They get the money back, so they won't get a payment link.</p>
          <div className="chips">
            {bill.people.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`chip chip--select ${bill.payee.personId === p.id ? 'is-active' : ''}`}
                aria-pressed={bill.payee.personId === p.id}
                onClick={() => dispatch({ type: 'set-payee', patch: { personId: p.id } })}
              >
                {p.name}
              </button>
            ))}
            <button
              type="button"
              className={`chip chip--select ${!bill.payee.personId ? 'is-active' : ''}`}
              aria-pressed={!bill.payee.personId}
              onClick={() => dispatch({ type: 'set-payee', patch: { personId: '' } })}
            >
              Someone else
            </button>
          </div>

          {!bill.payee.personId && (
            <label className="field">
              <span>Payer's name (shown in the UPI app)</span>
              <input
                type="text"
                maxLength={50}
                placeholder="Name"
                value={bill.payee.name}
                onChange={(e) => dispatch({ type: 'set-payee', patch: { name: e.target.value } })}
              />
            </label>
          )}
        </section>
      )}
    </>
  );
}
