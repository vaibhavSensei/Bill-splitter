import { useState } from 'react';

/** First screen on a shared link: pick your name, or join with a new one. */
export function WhoAreYou({ bill, onPick, onJoin }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function join(e) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    const existing = bill.people.find((p) => p.name.toLowerCase() === n.toLowerCase());
    if (existing) return onPick(existing.id); // typed a name that's already there: that's them

    setBusy(true);
    setError('');
    try {
      await onJoin(n);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Who are you?</h2>
      {bill.people.length > 0 && (
        <>
          <p className="hint">Tap your name:</p>
          <div className="chips">
            {bill.people.map((p) => (
              <button key={p.id} type="button" className="chip chip--select" onClick={() => onPick(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
          <p className="hint" style={{ marginTop: 16 }}>Not in the list?</p>
        </>
      )}

      {bill.locked ? (
        <p className="warn">This bill is locked, so new people can't join. Ask the person who shared it.</p>
      ) : (
        <form className="add-person" onSubmit={join}>
          <input
            type="text"
            placeholder="Your name"
            aria-label="Your name"
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus={bill.people.length === 0}
          />
          <button type="submit" className="btn" disabled={!name.trim() || busy}>
            {busy ? 'Joining…' : 'Join'}
          </button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
