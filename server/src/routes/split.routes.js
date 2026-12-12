import { Router } from 'express';
import { buildSplitResponse } from '../split/splitResponse.js';

export const splitRouter = Router();

/**
 * POST /api/split   (split on one phone, nothing saved)
 *
 * Body:     { bill: Bill, options?: { tipMode, unclaimed } }   (money in paise)
 * Response: the splitBill() result, plus a `payment` object for each person
 *           (see buildSplitResponse).
 */
splitRouter.post('/', async (req, res, next) => {
  try {
    const { bill, options } = req.body ?? {};
    res.json(await buildSplitResponse(bill, options));
  } catch (err) {
    next(err);
  }
});
