import { useState } from 'react';
import { formatRupees } from '../lib/money.js';
import { matchItems } from '../lib/matchItems.js';

/**
 * "Type what you had": paste or type your order the way you'd text it,
 * see which items it matches, then tick them all at once.
 */
function QuickClaim({ bill, meId, onToggle }) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState(null); // Set of item ids, once matched

  const matches = picked ? matchItems(text, bill.items) : [];
  const nameOf = Object.fromEntries(bill.items.map((it) => [it.id, it.name]));

  function find(e) {
    e.preventDefault();
    const found = matchItems(text, bill.items);
    setPicked(new Set(found.filter((m) => m.strong).map((m) => m.itemId)));
  }

  function apply() {
    for (const id of picked) {
      const item = bill.items.find((it) => it.id === id);
      if (item && !item.claimedBy.includes(meId)) onToggle(id, true);
    }
    setText('');
    setPicked(null);
  }

  return (
    <details className="quick-claim">
      <summary>Or type what you had…</summary>
      <form onSubmit={find} className="add-person">
        <input
          type="text"
          placeholder='e.g. "paneer, 2 naan and a coke"'
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPicked(null);
          }}
        />
        <button type="submit" className="btn btn--ghost" disabled={!text.trim()}>Find</button>
      </form>

      {picked && matches.length === 0 && <p className="hint">No matching items. Try the names on the receipt.</p>}
      {picked && matches.length > 0 && (
        <>
          <p className="hint">Is this what you had? Untick anything that's wrong.</p>
          <div className="chips">
            {matches.map((m) => (
              <label key={m.itemId} className={`chip chip--select ${picked.has(m.itemId) ? 'is-active' : ''}`}>
                <input
                  type="checkbox"
                  className="visually-hidden"
                  checked={picked.has(m.itemId)}
                  onChange={() => {
                    const next = new Set(picked);
                    if (next.has(m.itemId)) next.delete(m.itemId);
                    else next.add(m.itemId);
                    setPicked(next);
                  }}
                />
                {picked.has(m.itemId) ? '✓ ' : ''}{nameOf[m.itemId]}
              </label>
            ))}
          </div>
          <button type="button" className="btn" style={{ marginTop: 12 }} disabled={picked.size === 0} onClick={apply}>
            Tick {picked.size} item{picked.size === 1 ? '' : 's'}
          </button>
        </>
      )}
    </details>
  );
}

/** The receipt items: tap to say "I had this". Shows who else had each one. */
export function SharedItems({ bill, meId, onToggle }) {
  const nameOf = Object.fromEntries(bill.people.map((p) => [p.id, p.name]));
  const mineCount = bill.items.filter((it) => it.claimedBy.includes(meId)).length;
  const unclaimed = bill.items.filter((it) => it.claimedBy.length === 0).length;

  return (
    <section className="card">
      <h2>
        What did you have? <span className="muted">({mineCount} ticked)</span>
      </h2>
      {bill.locked && <p className="warn">🔒 Locked by the organiser: items can't be changed now.</p>}
      {!bill.locked && <QuickClaim bill={bill} meId={meId} onToggle={onToggle} />}

      <ul className="claim-list">
        {bill.items.map((item) => {
          const mine = item.claimedBy.includes(meId);
          const others = item.claimedBy.filter((pid) => pid !== meId).map((pid) => nameOf[pid] ?? '?');
          const n = item.claimedBy.length;
          return (
            <li key={item.id} className={`claim ${mine ? 'is-mine' : ''} ${n === 0 ? 'is-unclaimed' : ''}`}>
              <button
                type="button"
                className="claim__main"
                aria-pressed={mine}
                disabled={bill.locked}
                onClick={() => onToggle(item.id, !mine)}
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
                    {[mine && 'You', ...others].filter(Boolean).join(', ')}
                    {n > 1 && ` · ${formatRupees(Math.round(item.pricePaise / n))} each`}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {unclaimed > 0 && (
        <p className="hint">
          {unclaimed} item{unclaimed > 1 ? 's' : ''} nobody has ticked yet. If it stays that way, it's split among
          everyone.
        </p>
      )}
    </section>
  );
}
