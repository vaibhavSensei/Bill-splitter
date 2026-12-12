import { useState } from 'react';
import { createSharedBill } from '../lib/api.js';
import { toApiBill, clearDraft } from '../lib/billReducer.js';
import { setAdminToken, setMe } from '../lib/identity.js';

/**
 * Group mode entry point: saves the bill on the server and opens its share
 * page. This browser keeps the admin token, so it stays the bill's
 * "creator" (can lock it, set the payer, remove people).
 */
export function ShareGroupCard({ bill }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function share() {
    setBusy(true);
    setError('');
    try {
      const { shareId, adminToken } = await createSharedBill(toApiBill(bill));
      setAdminToken(shareId, adminToken);
      if (bill.payee.personId) setMe(shareId, bill.payee.personId); // the creator is usually the payer
      clearDraft(); // the bill now lives on the server
      window.location.assign(`/b/${shareId}`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <section className="card card--accent">
      <h2>Let everyone pick their own items</h2>
      <p className="hint">
        Get a link for the group chat. Friends open it, tap their name, and tick what they had,
        from their own phones. Everyone sees the changes live.
      </p>
      <button type="button" className="btn" onClick={share} disabled={busy}>
        {busy ? 'Creating link…' : '🔗 Create group link'}
      </button>
      {error && <p className="error">{error}</p>}
      <p className="hint">Or carry on below to split it yourself on this phone.</p>
    </section>
  );
}
