import { Router } from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { preprocess } from '../receipt/preprocess.js';
import { recognize } from '../receipt/ocr.js';
import { parseReceipt } from '../receipt/parseReceipt.js';
import { HttpError, asyncRoute } from '../utils/httpError.js';

export const receiptsRouter = Router();

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB: phone photos are usually 2-5 MB

// The photo is kept in memory only, never written to disk: receipts can
// contain personal details (names, phone numbers, card digits).
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype?.startsWith('image/')) cb(null, true);
    else cb(new HttpError(400, 'Please upload a photo (JPG or PNG)'));
  },
});

// OCR is heavy (a few seconds of CPU), so limit how often one person can scan.
const scanLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Number(process.env.SCAN_RATE_LIMIT ?? 10),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many scans. Please wait a minute and try again.' },
});

/** multer errors (file too big...) -> friendly 4xx */
function handleUpload(req, res, next) {
  upload.single('receipt')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, 'Photo is too big (max 10 MB)'));
      return next(new HttpError(400, `Upload problem: ${err.message}`));
    }
    next(err);
  });
}

/**
 * POST /api/receipts/scan   (multipart/form-data, field "receipt" = the photo)
 *
 * Response: {
 *   receipt: { merchant, date, items[], charges[], totalPaise, subtotalPaise, warnings[], lines[] },
 *   ocr: { text, confidence (0-100), ms }
 * }
 * Items come back unclaimed, ready to load into the bill screen.
 */
receiptsRouter.post(
  '/scan',
  scanLimiter,
  handleUpload,
  asyncRoute(async (req, res) => {
    if (!req.file) throw new HttpError(400, 'No photo received. Send it in the "receipt" field.');

    const started = Date.now();
    const cleaned = await preprocess(req.file.buffer);
    const { text, confidence } = await recognize(cleaned);
    const receipt = parseReceipt(text);

    if (confidence < 50) {
      receipt.warnings.unshift(
        `The photo was hard to read (${confidence}% confidence). Check the items, or retake it flat, in good light.`
      );
    }

    res.json({ receipt, ocr: { text, confidence, ms: Date.now() - started } });
  })
);
