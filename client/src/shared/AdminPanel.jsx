import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { removePerson, updateBill } from '../lib/api.js';
import { shareUrl } from '../lib/identity.js';

/**
 * Only shown in the browser that created the bill (it has the admin token).
 * Share the link, set who paid + their UPI ID, lock claims, remove people.
 */
export function AdminPanel({ bill, adminToken, onBill }) {
  const url = shareUrl(bill.shareId);
  const [qr, setQr] = useState('');
  const [upi, setUpi] = useState(bill.payee.upiId);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const onlyThisComputer = ['localhost', '127.0.0.1'].includes(window.location.hostname);

  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 200 }).then(setQr).catch(() => setQr(''));
  }, [url]);

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      const { bill: updated } = await action();
      onBill(updated);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const patch = (body) => run(() => updateBill(bill.shareId, body, adminToken));

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link:', url);
    }
  }

  const invite = `Tap the items you had${bill.merchant ? ` at ${bill.merchant}` : ''}, and pay your share by UPI: ${url}`;

  return (
    <section className="card card--accent">
      <h2>You're the organiser</h2>

      <div className="share">
        {qr && <img src={qr} alt="QR code to open this bill" width="120" height="120" className="share__qr" />}
        <div className="share__body">
          <p className="hint">Friends at the table can scan this, or send the link to the group:</p>
          <input type="text" readOnly value={url} aria-label="Share link" onFocus={(e) => e.target.select()} />
          <div className="share__buttons">
            <button type="button" className="btn btn--ghost" onClick={copyLink}>
              {copied ? 'Copied ✓' : 'Copy link'}
            </button>
            <a
              className="btn"
              href={`https://wa.me/?text=${encodeURIComponent(invite)}`}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp
            </a>
          </div>
        </div>
      </div>
      {onlyThisComputer && (
        <p className="warn">
          This link uses "localhost", so it only works on this computer. To open it on phones (same Wi-Fi),
          run <code>npm run dev:lan</code> and open the app using the "Network" address it prints.
        </p>
      )}

      <label className="field">
        <span>Who paid the bill?</span>
        <select
          value={bill.payee.personId}
          disabled={busy}
          onChange={(e) => patch({ payee: { personId: e.target.value } })}
        >
          <option value="">Not chosen yet</option>
          {bill.people.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>

      <form
        className="field"
        onSubmit={(e) => {
          e.preventDefault();
          patch({ payee: { upiId: upi } });
        }}
      >
        <span>Payer's UPI ID</span>
        <div className="add-person">
          <input
            type="text"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="name@bank"
            value={upi}
            onChange={(e) => setUpi(e.target.value)}
          />
          <button type="submit" className="btn btn--ghost" disabled={busy || upi.trim() === bill.payee.upiId}>
            Save
          </button>
        </div>
      </form>

      {bill.people.length > 0 && (
        <div className="field">
          <span>People</span>
          <div className="chips" style={{ marginTop: 0 }}>
            {bill.people.map((p) => (
              <span key={p.id} className="chip chip--person">
                {p.name}
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`Remove ${p.name}? Their ticked items will be un-ticked.`)) {
                      run(() => removePerson(bill.shareId, p.id, adminToken));
                    }
                  }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="admin__lock">
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => patch({ locked: !bill.locked })}>
          {bill.locked ? '🔓 Unlock items' : '🔒 Lock items (everyone is done)'}
        </button>
      </div>

      {error && <p className="error">{error}</p>}
    </section>
  );
}
