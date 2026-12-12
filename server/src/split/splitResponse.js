import { splitBill } from './splitBill.js';
import { buildUpiLink, UpiError } from '../upi/upiLink.js';
import { toQrDataUrl } from '../upi/qrCode.js';
import { toRupees } from '../models/bill.js';

/**
 * splitBill() + a `payment` object for each person (UPI link, QR, message).
 * Used by POST /api/split (the app splitting on one phone) and by
 * GET /api/bills/:shareId/split (group mode).
 *
 * PAID AMOUNTS (group mode)
 *   people[].paidPaise = how much someone has already paid. Their share can
 *   still change after they pay (someone else ticks a shared item, an
 *   unclaimed item gets claimed...), so we compare:
 *
 *     duePaise = totalPaise - paidPaise
 *       > 0  -> still owes this much (a top-up, if they paid before)
 *       = 0  -> settled
 *       < 0  -> paid too much: the payer gives back -duePaise
 *
 *   payment.status:
 *     'pay'            -> { amount, upiLink, qr, shareText, topUp }   amount = what's still due
 *     'settled'        paid exactly their share
 *     'refund'         -> { refundAmount }   overpaid, gets money back
 *     'payee'          this person paid the bill, so they collect
 *     'nothing-to-pay' their share is 0 and they paid nothing
 *     'no-upi-id'      owes money, but the payer's UPI ID hasn't been given yet
 */
export async function buildSplitResponse(bill, options) {
  const result = splitBill(bill, options);

  const payee = bill.payee ?? {};
  if (payee.personId && !bill.people.some((p) => p.id === payee.personId)) {
    throw new UpiError(`Payer "${payee.personId}" is not one of the people on this bill`);
  }

  const paidById = Object.fromEntries(
    bill.people.map((p) => [p.id, Number.isSafeInteger(p.paidPaise) && p.paidPaise > 0 ? p.paidPaise : 0])
  );
  const payeeName =
    payee.name?.trim() || bill.people.find((p) => p.id === payee.personId)?.name || '';
  const upiId = payee.upiId?.trim() ?? '';
  if (!upiId) result.warnings.push("Add the payer's UPI ID to create payment links");

  const place = bill.merchant?.trim() || 'the bill';
  const sums = { toCollect: 0, collected: 0, outstanding: 0, refunds: 0 };

  for (const person of result.people) {
    if (person.personId === payee.personId) {
      person.paidPaise = 0;
      person.duePaise = 0;
      person.payment = { status: 'payee' };
      continue;
    }

    const paid = paidById[person.personId] ?? 0;
    const due = person.totalPaise - paid;
    person.paidPaise = paid;
    person.duePaise = due;

    sums.toCollect += person.totalPaise;
    sums.collected += Math.min(paid, person.totalPaise); // overpayment is going back, so it doesn't count
    if (due > 0) sums.outstanding += due;
    if (due < 0) sums.refunds += -due;

    if (due === 0) {
      person.payment = { status: paid > 0 ? 'settled' : 'nothing-to-pay' };
    } else if (due < 0) {
      person.payment = { status: 'refund', refundAmount: toRupees(-due) };
    } else if (!upiId) {
      person.payment = { status: 'no-upi-id', topUp: paid > 0 };
    } else {
      const topUp = paid > 0;
      const amount = toRupees(due);
      const upiLink = buildUpiLink({
        upiId,
        name: payeeName || 'Bill payer',
        amountPaise: due,
        note: `${place} - ${person.name}${topUp ? ' (balance)' : "'s share"}`,
      });
      person.payment = {
        status: 'pay',
        topUp,
        amount,
        upiLink,
        qr: await toQrDataUrl(upiLink),
        shareText: topUp
          ? `Hi ${person.name}, your share for ${place} changed to Rs ${toRupees(person.totalPaise)}. ` +
            `You've paid Rs ${toRupees(paid)}, so Rs ${amount} is left. ` +
            `Pay ${payeeName || 'me'} on UPI: ${upiId} or tap ${upiLink}`
          : `Hi ${person.name}, your share for ${place} is Rs ${amount}. ` +
            `Pay ${payeeName || 'me'} on UPI: ${upiId} or tap ${upiLink}`,
      };
    }
  }

  result.summary.payeePersonId = payee.personId || null;
  result.summary.toCollectPaise = sums.toCollect; // total owed to the payer
  result.summary.collectedPaise = sums.collected; // received so far (not counting overpayments)
  result.summary.outstandingPaise = sums.outstanding; // still to be paid
  result.summary.refundsPaise = sums.refunds; // the payer has to give back
  return result;
}
