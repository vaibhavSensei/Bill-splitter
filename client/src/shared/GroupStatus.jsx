import { formatRupees } from '../lib/money.js';

/**
 * Everyone at a glance: their share and where they stand. Because we know
 * HOW MUCH each person paid, someone whose share changed after paying shows
 * as "owes ₹X more" or "gets ₹X back", not just "paid".
 */
export function GroupStatus({ split, meId, canSettleRefunds, onSettleRefund }) {
  if (!split?.summary) return null;
  const { summary } = split;

  return (
    <section className="card">
      <h2>Everyone</h2>
      <ul className="group-list">
        {split.people.map((p) => {
          const { status, topUp, refundAmount } = p.payment;
          let badge;
          if (status === 'payee') badge = <span className="badge badge--payee">Paid the bill</span>;
          else if (status === 'settled') badge = <span className="badge badge--paid">Paid ✓</span>;
          else if (status === 'nothing-to-pay') badge = <span className="badge">Nothing to pay</span>;
          else if (status === 'refund') badge = <span className="badge badge--refund">Gets ₹{refundAmount} back</span>;
          else if (topUp) badge = <span className="badge badge--pending">Owes {formatRupees(p.duePaise)} more</span>;
          else badge = <span className="badge badge--pending">Pending</span>;

          return (
            <li key={p.personId} className={p.personId === meId ? 'is-me' : ''}>
              <span>
                {p.name}
                {p.personId === meId && <span className="muted"> (you)</span>}
              </span>
              <span className="group-list__right">
                <span className="group-list__amount">{formatRupees(p.totalPaise)}</span>
                {badge}
                {status === 'refund' && canSettleRefunds && (
                  <button type="button" className="link-btn" onClick={() => onSettleRefund(p.personId)}>
                    Refunded
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      {summary.toCollectPaise > 0 && (
        <>
          <div className="progress" aria-hidden="true">
            <div
              className="progress__bar"
              style={{ width: `${Math.round((summary.collectedPaise / summary.toCollectPaise) * 100)}%` }}
            />
          </div>
          <p className="hint">
            {formatRupees(summary.collectedPaise)} of {formatRupees(summary.toCollectPaise)} paid back
            {summary.refundsPaise > 0 && ` · ${formatRupees(summary.refundsPaise)} to give back`}
          </p>
        </>
      )}

      <p className="hint">
        Total {formatRupees(summary.computedTotalPaise)}
        {summary.matchesPrinted === false && ' (does not match the receipt total!)'}
      </p>
    </section>
  );
}
