// Makes an HTML page with the UPI QR codes for the sample bill, so you can
// check them with a real phone (Step 2.2 "DONE WHEN").
//
// Run with YOUR OWN UPI ID, so any test payment goes to yourself:
//   npm run qr -- yourname@okhdfcbank
//
// Then open the printed file in a browser and scan a code with GPay or
// PhonePe. Check the name and amount, then press back. No need to pay.
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { createApp } from '../src/app.js';

const upiId = process.argv[2];
if (!upiId) {
  console.error('Usage: npm run qr -- yourname@bank   (use your OWN UPI ID)');
  process.exit(1);
}

const bill = JSON.parse(
  fs.readFileSync(new URL('../data/sample-bill.json', import.meta.url), 'utf8')
);
bill.payee = { ...bill.payee, upiId, name: 'Me (test)' };

const res = await request(createApp()).post('/api/split').send({ bill });
if (res.status !== 200) {
  console.error('Error:', res.body.error);
  process.exit(1);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const cards = res.body.people
  .filter((p) => p.payment.status === 'pay')
  .map((p) => `
    <div class="card">
      <h2>${esc(p.name)}: Rs ${esc(p.payment.amount)}</h2>
      <img src="${p.payment.qr}" alt="QR for ${esc(p.name)}">
      <p><a href="${esc(p.payment.upiLink)}">Tap to pay (on phone)</a></p>
      <code>${esc(p.payment.upiLink)}</code>
    </div>`)
  .join('');

const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>UPI QR preview</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 24px; background: #f6f6f6; }
  .card { background: #fff; border-radius: 12px; padding: 16px; margin: 0 0 16px;
          max-width: 360px; box-shadow: 0 1px 4px rgba(0,0,0,.08); }
  code { display: block; font-size: 12px; word-break: break-all; color: #555; }
  .warn { background: #fff3cd; padding: 12px; border-radius: 8px; max-width: 360px; }
</style></head><body>
<p class="warn">Test page. Payments go to <b>${esc(upiId)}</b>. Check the name and amount, then press back.</p>
${cards}
</body></html>`;

const out = path.join(os.tmpdir(), 'bill-splitter-qr-preview.html');
fs.writeFileSync(out, html);
console.log(`QR preview written to:\n  ${out}`);
