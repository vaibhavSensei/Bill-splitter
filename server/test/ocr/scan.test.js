// Slow tests: real OCR on generated receipt images, through the real API.
// Run with: npm run test:ocr   (the first run downloads the ~5 MB English model)
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { stopOcr } from '../../src/receipt/ocr.js';
import { makeReceiptImage, SAMPLE_RECEIPT_LINES } from '../helpers/makeReceipt.js';

const app = createApp();
const scan = (buf, name = 'receipt.jpg', type = 'image/jpeg') =>
  request(app).post('/api/receipts/scan').attach('receipt', buf, { filename: name, contentType: type });

describe('POST /api/receipts/scan (real OCR)', function () {
  this.timeout(120000);
  after(stopOcr);

  for (const [name, opts] of [
    ['a clean receipt', {}],
    ['a receipt with a shadow, faded and blurred', { shadow: true, faded: true, blur: 1.2 }],
  ]) {
    it(`reads ${name} into a bill that adds up`, async () => {
      const res = await scan(await makeReceiptImage(SAMPLE_RECEIPT_LINES, opts)).expect(200);
      const { receipt, ocr } = res.body;

      assert.equal(receipt.items.length, 5, ocr.text);
      assert.deepEqual(
        receipt.items.map((i) => i.pricePaise),
        [28000, 20000, 24000, 12000, 12000]
      );
      assert.deepEqual(receipt.charges.map((c) => c.amountPaise), [4800, 2400, 2400]);
      assert.equal(receipt.totalPaise, 105600);
      assert.deepEqual(receipt.warnings, []);
      assert.ok(ocr.confidence > 50);
      assert.ok(receipt.items.every((i) => Array.isArray(i.claimedBy) && i.claimedBy.length === 0));
    });
  }

  it('400 for a file that is not an image (even if it claims to be)', async () => {
    const res = await scan(Buffer.from('definitely not a jpeg'), 'fake.jpg').expect(400);
    assert.match(res.body.error, /isn't an image/);
  });

  it('400 for a non-image upload type', async () => {
    await scan(Buffer.from('hello'), 'notes.txt', 'text/plain').expect(400);
  });

  it('400 when no file is sent', async () => {
    await request(app).post('/api/receipts/scan').expect(400);
  });

  it('413 for a photo over 10 MB', async () => {
    const res = await scan(Buffer.alloc(11 * 1024 * 1024), 'huge.jpg').expect(413);
    assert.match(res.body.error, /too big/);
  });
});
