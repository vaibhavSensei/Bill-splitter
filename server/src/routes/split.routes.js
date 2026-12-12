import { Router } from 'express';
import { splitBill } from '../split/splitBill.js';
import { buildUpiLink, UpiError } from '../upi/upiLink.js';
import { toQrDataUrl } from '../upi/qrCode.js';
import { toRupees } from '../models/bill.js';

export const splitRouter = Router();

/**
 * POST /api/split
 *
 * Body:     { bill: Bill, options?: { tipMode, unclaimed } }   (money in paise)
 * Response: the splitBill() result, plus a `payment` object for each person:
 *
 *   { status: 'pay', amount: '293.31', upiLink, qr, shareText }
 *   { status: 'payee' }           this person paid the bill, so they collect
 *   { status: 'nothing-to-pay' }  their total is 0
 *   { status: 'no-upi-id' }       the payer's UPI ID hasn't been given yet
 */
splitRouter.post('/', async (req, res, next) => {
  try {
    const { bill, options } = req.body ?? {};
    const result = splitBill(bill, options);

    const payee = bill.payee ?? {};
    const payeeName = payee.name?.trim();
    const hasUpi = Boolean(payee.upiId?.trim());

    if (payee.personId && !bill.people.some((p) => p.id === payee.personId)) {
      throw new UpiError(`Payer "${payee.personId}" is not one of the people on this bill`);
    }
    if (!hasUpi) {
      result.warnings.push("Add the payer's UPI ID to create payment links");
    }

    const place = bill.merchant?.trim() || 'the bill';
    let collectPaise = 0;

    for (const person of result.people) {
      person.payment = await paymentFor(person);
    }

    async function paymentFor(person) {
      if (person.personId === payee.personId) return { status: 'payee' };
      if (person.totalPaise === 0) return { status: 'nothing-to-pay' };
      collectPaise += person.totalPaise;
      if (!hasUpi) return { status: 'no-upi-id' };

      const amount = toRupees(person.totalPaise);
      const upiLink = buildUpiLink({
        upiId: payee.upiId,
        name: payeeName || 'Bill payer',
        amountPaise: person.totalPaise,
        note: `${place} - ${person.name}'s share`,
      });

      return {
        status: 'pay',
        amount,
        upiLink,
        qr: await toQrDataUrl(upiLink),
        shareText:
          `Hi ${person.name}, your share for ${place} is Rs ${amount}. ` +
          `Pay ${payeeName || 'me'} on UPI: ${payee.upiId.trim()} or tap ${upiLink}`,
      };
    }

    result.summary.payeePersonId = payee.personId ?? null;
    result.summary.toCollectPaise = collectPaise; // total owed to the payer

    res.json(result);
  } catch (err) {
    next(err);
  }
});
