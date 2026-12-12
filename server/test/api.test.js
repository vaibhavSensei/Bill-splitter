import assert from 'node:assert/strict';
import fs from 'node:fs';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();
const sample = () =>
  JSON.parse(fs.readFileSync(new URL('../data/sample-bill.json', import.meta.url)));

describe('POST /api/split', () => {
  it('returns each share with a UPI link and QR code', async () => {
    const res = await request(app).post('/api/split').send({ bill: sample() }).expect(200);
    const [rahul, priya, amit] = res.body.people;

    // Rahul paid the bill, so he collects instead of paying
    assert.deepEqual(rahul.payment, { status: 'payee' });

    assert.equal(priya.payment.status, 'pay');
    assert.equal(priya.payment.amount, '359.35');
    assert.equal(
      priya.payment.upiLink,
      'upi://pay?pa=rahul@okicici&pn=Rahul&am=359.35&cu=INR' +
        '&tn=Spice%20Garden%20Restaurant%20-%20Priya\'s%20share'
    );
    assert.match(priya.payment.qr, /^data:image\/png;base64,/);
    assert.match(priya.payment.shareText, /Priya.*Rs 359\.35/);

    assert.equal(amit.payment.amount, '403.34');

    // Rahul collects Priya's + Amit's shares
    assert.equal(res.body.summary.toCollectPaise, 35935 + 40334);
    assert.equal(res.body.summary.matchesPrinted, true);
  });

  it('passes options through (tip split equally)', async () => {
    const bill = sample();
    bill.charges = [{ id: 't', type: 'tip', label: 'Tip', amountPaise: 3000 }];
    bill.totalPaise = 99000;
    const res = await request(app)
      .post('/api/split')
      .send({ bill, options: { tipMode: 'equal' } })
      .expect(200);
    for (const p of res.body.people) assert.equal(p.charges[0].amountPaise, 1000);
  });

  it('works without a UPI ID, but warns and gives no links', async () => {
    const bill = sample();
    delete bill.payee.upiId;
    const res = await request(app).post('/api/split').send({ bill }).expect(200);
    assert.equal(res.body.people[1].payment.status, 'no-upi-id');
    assert.ok(res.body.warnings.some((w) => /UPI ID/.test(w)));
  });

  it('marks people with nothing to pay', async () => {
    const bill = sample();
    bill.people.push({ id: 'p4', name: 'Neha' });
    const res = await request(app).post('/api/split').send({ bill }).expect(200);
    assert.deepEqual(res.body.people[3].payment, { status: 'nothing-to-pay' });
  });

  it('works when the payer is not one of the people', async () => {
    const bill = sample();
    delete bill.payee.personId;
    const res = await request(app).post('/api/split').send({ bill }).expect(200);
    assert.ok(res.body.people.every((p) => p.payment.status === 'pay'));
    assert.equal(res.body.summary.toCollectPaise, 105600);
  });

  describe('errors', () => {
    it('400 for an invalid UPI ID', async () => {
      const bill = sample();
      bill.payee.upiId = 'not-a-upi-id';
      const res = await request(app).post('/api/split').send({ bill }).expect(400);
      assert.match(res.body.error, /not a valid UPI ID/);
    });

    it('400 when the payer id is not one of the people', async () => {
      const bill = sample();
      bill.payee.personId = 'p99';
      await request(app).post('/api/split').send({ bill }).expect(400);
    });

    it('400 for a bill that cannot be split', async () => {
      const res = await request(app).post('/api/split').send({ bill: { people: [] } }).expect(400);
      assert.match(res.body.error, /at least one person/);
    });

    it('400 when the bill is missing', async () => {
      await request(app).post('/api/split').send({}).expect(400);
    });

    it('400 for broken JSON', async () => {
      const res = await request(app)
        .post('/api/split')
        .set('Content-Type', 'application/json')
        .send('{"bill": ')
        .expect(400);
      assert.match(res.body.error, /not valid JSON/);
    });

    it('404 as JSON for an unknown route', async () => {
      const res = await request(app).get('/api/nope').expect(404);
      assert.ok(res.body.error);
    });
  });
});
