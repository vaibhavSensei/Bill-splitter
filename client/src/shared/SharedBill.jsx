import { useState } from 'react';
import { joinBill, setClaim, setPaid } from '../lib/api.js';
import { getAdminToken, getMe, setMe } from '../lib/identity.js';
import { useLiveBill } from '../lib/useLiveBill.js';
import { PersonCard } from '../components/PersonCard.jsx';
import { WhoAreYou } from './WhoAreYou.jsx';
import { SharedItems } from './SharedItems.jsx';
import { GroupStatus } from './GroupStatus.jsx';
import { AdminPanel } from './AdminPanel.jsx';

/**
 * The page friends open from the shared link: /b/<shareId>
 *   1. "Who are you?" (remembered in this browser)
 *   2. Tick your items (everyone sees it live)
 *   3. See your share, pay by UPI, tap "I've paid"
 */
export function SharedBill({ shareId }) {
  const { bill, setBill, split, error, connected, reload } = useLiveBill(shareId);
  const [meId, setMeId] = useState(() => getMe(shareId));
  const [adminToken] = useState(() => getAdminToken(shareId));
  const [notice, setNotice] = useState('');

  function chooseMe(personId) {
    setMe(shareId, personId);
    setMeId(personId);
  }

  function showError(e) {
    setNotice(e.message);
    setTimeout(() => setNotice(''), 4000);
    reload(); // our copy may be out of date: get the real one
  }

  if (error) {
    return (
      <Shell>
        <div className="card" role="alert">
          <p className="error">{error.status === 404 ? "This bill doesn't exist (check the link)." : error.message}</p>
          {error.status !== 404 && <button type="button" className="btn" onClick={reload}>Try again</button>}
          <p><a href="/">Start a new bill</a></p>
        </div>
      </Shell>
    );
  }
  if (!bill) {
    return <Shell><p className="card muted" role="status">Loading bill…</p></Shell>;
  }

  const me = bill.people.find((p) => p.id === meId) ?? null; // null if never chosen or removed
  const myShare = split?.people?.find((p) => p.personId === me?.id);

  async function toggle(itemId, claimed) {
    // show the tick straight away, then let the server confirm
    setBill({
      ...bill,
      items: bill.items.map((it) =>
        it.id !== itemId
          ? it
          : {
              ...it,
              claimedBy: claimed
                ? [...new Set([...it.claimedBy, me.id])]
                : it.claimedBy.filter((pid) => pid !== me.id),
            }
      ),
    });
    try {
      const d = await setClaim(shareId, itemId, me.id, claimed);
      setBill(d.bill);
    } catch (e) {
      showError(e);
    }
  }

  // paid=true: "I'm settled at my current share" (the server works out the amount)
  async function markPaid(personId, paid) {
    try {
      const d = await setPaid(shareId, personId, paid);
      setBill(d.bill);
    } catch (e) {
      showError(e);
    }
  }

  const payerName =
    split?.people?.find((p) => p.payment.status === 'payee')?.name || bill.payee.name || 'the payer';

  return (
    <Shell
      title={bill.merchant || 'Shared bill'}
      connected={connected}
      right={me && (
        <button type="button" className="link-btn" onClick={() => chooseMe('')}>
          Not {me.name}?
        </button>
      )}
    >
      {notice && <p className="error toast" role="alert">{notice}</p>}

      {adminToken && <AdminPanel bill={bill} adminToken={adminToken} onBill={setBill} />}

      {!me ? (
        <WhoAreYou
          bill={bill}
          onPick={chooseMe}
          onJoin={async (name) => {
            const d = await joinBill(shareId, name);
            setBill(d.bill);
            chooseMe(d.person.id);
          }}
        />
      ) : (
        <>
          <p className="hello">
            Hi <b>{me.name}</b>! Tick what you had, and your share updates below.
          </p>
          <SharedItems bill={bill} meId={me.id} onToggle={toggle} />

          {myShare && (
            <PersonCard person={myShare} payerName={payerName} highlight defaultOpen>
              <PaidButton person={myShare} onPaid={(paid) => markPaid(me.id, paid)} />
            </PersonCard>
          )}
        </>
      )}

      {split?.warnings?.length > 0 && (
        <ul className="warn-list">
          {split.warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}

      <GroupStatus
        split={split}
        meId={me?.id}
        // the organiser or the payer can confirm "I gave the refund back"
        canSettleRefunds={Boolean(adminToken) || (me && me.id === bill.payee.personId)}
        onSettleRefund={(personId) => markPaid(personId, true)}
      />
    </Shell>
  );
}

/** The button under "my share". What it says depends on where I stand. */
function PaidButton({ person, onPaid }) {
  const { status, topUp, amount, refundAmount } = person.payment;
  const style = { marginTop: 12, width: '100%' };

  if (status === 'pay' || status === 'no-upi-id') {
    return (
      <button type="button" className="btn btn--paid" style={style} onClick={() => onPaid(true)}>
        {topUp ? `I've paid the extra${amount ? ` ₹${amount}` : ''}` : "I've paid"}
      </button>
    );
  }
  if (status === 'refund') {
    return (
      <button type="button" className="btn btn--ghost" style={style} onClick={() => onPaid(true)}>
        I got ₹{refundAmount} back ✓
      </button>
    );
  }
  if (status === 'settled') {
    return (
      <button type="button" className="btn btn--ghost" style={style} onClick={() => onPaid(false)}>
        Undo "paid"
      </button>
    );
  }
  return null; // payee / nothing to pay
}

function Shell({ title = 'Bill Splitter', connected, right, children }) {
  return (
    <div className="app app--shared">
      <header className="topbar">
        <h1>
          {title}
          {connected !== undefined && (
            <span
              className={`live-dot ${connected ? 'is-on' : ''}`}
              title={connected ? 'Live: changes appear instantly' : 'Reconnecting…'}
              aria-label={connected ? 'Live' : 'Reconnecting'}
            />
          )}
        </h1>
        <div className="topbar__actions">{right}</div>
      </header>
      <main>{children}</main>
    </div>
  );
}
