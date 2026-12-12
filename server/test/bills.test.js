import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import mongoose from 'mongoose';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { initRealtime, closeRealtime } from '../src/realtime.js';

// Needs the local MongoDB. Uses its own database, which is deleted afterwards.
const TEST_DB = process.env.MONGODB_URI_TEST ?? 'mongodb://127.0.0.1:27017/bill-splitter-test';

const app = createApp();
const sample = () => {
  const b = JSON.parse(fs.readFileSync(new URL('../data/sample-bill.json', import.meta.url)));
  delete b.id;
  return b;
};

/** Creates a shared bill. By default with no people, as when the creator shares straight away. */
async function createBill(overrides = {}) {
  const bill = { ...sample(), ...overrides };
  const res = await request(app).post('/api/bills').send({ bill }).expect(201);
  return res.body;
}

describe('Group mode: /api/bills', function () {
  this.timeout(10000);

  before(async () => {
    await connectDB(TEST_DB);
    await mongoose.connection.dropDatabase();
  });
  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDB();
  });

  describe('create & read', () => {
    it('creates a bill with a share link id and an admin token', async () => {
      const { shareId, adminToken, bill } = await createBill();
      assert.match(shareId, /^[\w-]{11}$/);
      assert.ok(adminToken.length >= 32);
      assert.equal(bill.items.length, 5);
      assert.equal(bill.locked, false);
    });

    it('never sends the admin token (or its hash) when reading', async () => {
      const { shareId } = await createBill();
      const res = await request(app).get(`/api/bills/${shareId}`).expect(200);
      const text = JSON.stringify(res.body);
      assert.doesNotMatch(text, /adminToken/);
      assert.equal(res.body.bill.shareId, shareId);
    });

    it('ignores fields the client must not set', async () => {
      const { bill } = await createBill({ locked: true, shareId: 'hacked123', adminTokenHash: 'x' });
      assert.equal(bill.locked, false);
      assert.notEqual(bill.shareId, 'hacked123');
    });

    it('drops claims by people who are not on the bill', async () => {
      const b = sample();
      b.people = [{ id: 'p1', name: 'Rahul' }];
      const { bill } = await createBill({ people: b.people });
      assert.deepEqual(bill.items.find((i) => i.id === 'i2').claimedBy, ['p1']);
    });

    it('rejects a bill with no items, or duplicate names', async () => {
      await request(app).post('/api/bills').send({ bill: { ...sample(), items: [] } }).expect(400);
      const people = [{ id: 'a', name: 'Asha' }, { id: 'b', name: ' asha ' }];
      await request(app).post('/api/bills').send({ bill: { ...sample(), people } }).expect(400);
    });

    it('rejects a bad UPI ID or bad prices (schema checks -> 400)', async () => {
      const bad = sample();
      bad.payee.upiId = 'not-upi';
      await request(app).post('/api/bills').send({ bill: bad }).expect(400);
      const bad2 = sample();
      bad2.items[0].pricePaise = 10.5;
      await request(app).post('/api/bills').send({ bill: bad2 }).expect(400);
    });

    it('404 for unknown or malformed share ids', async () => {
      await request(app).get('/api/bills/doesNotExist1').expect(404);
      await request(app).get('/api/bills/$where').expect(404);
    });
  });

  describe('join, claim, pay', () => {
    let shareId;
    beforeEach(async () => {
      ({ shareId } = await createBill({ people: [], payee: { name: 'Rahul', upiId: 'rahul@okicici' } }));
    });
    const join = (name) => request(app).post(`/api/bills/${shareId}/people`).send({ name });
    const claim = (itemId, personId, claimed = true) =>
      request(app).post(`/api/bills/${shareId}/claims`).send({ itemId, personId, claimed });

    it('lets people join, and blocks the same name twice (any case)', async () => {
      const res = await join('Priya').expect(201);
      assert.equal(res.body.person.name, 'Priya');
      assert.equal(res.body.bill.people.length, 1);
      await join('  PRIYA ').expect(409);
      await join('').expect(400);
    });

    it('claims and un-claims; claiming twice counts once', async () => {
      const priya = (await join('Priya')).body.person;
      await claim('i1', priya.id).expect(200);
      const res = await claim('i1', priya.id).expect(200);
      assert.deepEqual(res.body.bill.items.find((i) => i.id === 'i1').claimedBy, [priya.id]);

      const res2 = await claim('i1', priya.id, false).expect(200);
      assert.deepEqual(res2.body.bill.items.find((i) => i.id === 'i1').claimedBy, []);
    });

    it('keeps BOTH claims when two people tap the same item at the same time', async () => {
      const a = (await join('Asha')).body.person;
      const b = (await join('Bilal')).body.person;
      const c = (await join('Chetan')).body.person;
      await Promise.all([claim('i2', a.id), claim('i2', b.id), claim('i2', c.id)]);

      const { body } = await request(app).get(`/api/bills/${shareId}`);
      assert.deepEqual(
        body.bill.items.find((i) => i.id === 'i2').claimedBy.sort(),
        [a.id, b.id, c.id].sort()
      );
    });

    it('400 for unknown items or people, and bad input', async () => {
      const p = (await join('Priya')).body.person;
      await claim('nope', p.id).expect(400);
      await claim('i1', 'nobody').expect(400);
      await request(app).post(`/api/bills/${shareId}/claims`).send({ itemId: 'i1' }).expect(400);
    });

    const pay = (personId, paid = true) =>
      request(app).post(`/api/bills/${shareId}/paid`).send({ personId, paid });
    const splitFor = async (personId) =>
      (await request(app).get(`/api/bills/${shareId}/split`).expect(200)).body.people.find(
        (p) => p.personId === personId
      );

    describe('paying (records the amount, not just yes/no)', () => {
      // Fresh bill: Priya and Amit join. Each ticks one item alone first.
      let priya, amit;
      beforeEach(async () => {
        priya = (await join('Priya')).body.person;
        amit = (await join('Amit')).body.person;
        await claim('i5', priya.id); // Gulab Jamun Rs 120
        await claim('i3', amit.id); // Veg Biryani Rs 240
        for (const id of ['i1', 'i2', 'i4']) await claim(id, amit.id); // the rest -> Amit
      });

      it('"I\'ve paid" stores their current share, worked out by the server', async () => {
        const before = await splitFor(priya.id);
        const res = await pay(priya.id).expect(200);
        const stored = res.body.bill.people.find((p) => p.id === priya.id).paidPaise;
        assert.equal(stored, before.totalPaise);

        const after = await splitFor(priya.id);
        assert.equal(after.payment.status, 'settled');
        assert.equal(after.duePaise, 0);
      });

      it('share goes DOWN after paying -> refund', async () => {
        await claim('i4', priya.id); // Priya pays with Gulab Jamun + half the Coke...
        const paidShare = (await splitFor(priya.id)).totalPaise;
        await pay(priya.id).expect(200);

        await claim('i4', priya.id, false); // ...then un-ticks the Coke
        const now = await splitFor(priya.id);
        assert.equal(now.payment.status, 'refund');
        assert.equal(now.duePaise, now.totalPaise - paidShare);
        assert.ok(now.duePaise < 0);
        assert.equal(now.payment.refundAmount, ((paidShare - now.totalPaise) / 100).toFixed(2));
      });

      it('share goes UP after paying -> pay only the difference (top-up link)', async () => {
        const paidShare = (await splitFor(priya.id)).totalPaise;
        await pay(priya.id).expect(200);

        await claim('i1', priya.id); // now also shares the Paneer with Amit
        const now = await splitFor(priya.id);
        const extra = now.totalPaise - paidShare;
        assert.ok(extra > 0);
        assert.equal(now.payment.status, 'pay');
        assert.equal(now.payment.topUp, true);
        assert.equal(now.payment.amount, (extra / 100).toFixed(2));
        assert.match(now.payment.upiLink, new RegExp(`am=${(extra / 100).toFixed(2)}&`));

        await pay(priya.id).expect(200); // pays the extra -> settled again
        assert.equal((await splitFor(priya.id)).payment.status, 'settled');
      });

      it('summary adds up: collected + outstanding = to collect (when nobody overpaid)', async () => {
        await pay(priya.id);
        const { summary } = (await request(app).get(`/api/bills/${shareId}/split`)).body;
        assert.equal(summary.collectedPaise + summary.outstandingPaise, summary.toCollectPaise);
        assert.equal(summary.refundsPaise, 0);
      });

      it('undo sets it back to 0', async () => {
        await pay(priya.id);
        const res = await pay(priya.id, false).expect(200);
        assert.equal(res.body.bill.people.find((p) => p.id === priya.id).paidPaise, 0);
      });

      it('400 for someone with nothing to pay, or an unknown person', async () => {
        const neha = (await join('Neha')).body.person; // ticked nothing, everything is claimed
        await pay(neha.id).expect(400);
        await pay('nobody').expect(400);
      });
    });

    it('split: shows each person their amount and UPI link', async () => {
      const empty = await request(app).get(`/api/bills/${shareId}/split`).expect(200);
      assert.deepEqual(empty.body.people, []);

      const p = (await join('Priya')).body.person;
      await claim('i5', p.id);
      const res = await request(app).get(`/api/bills/${shareId}/split`).expect(200);
      const priya = res.body.people[0];
      assert.equal(priya.payment.status, 'pay');
      assert.match(priya.payment.upiLink, /^upi:\/\/pay\?pa=rahul@okicici/);
      // only Priya so far, so the unclaimed items are split onto her (with a warning)
      assert.ok(res.body.warnings.some((w) => /not claimed/.test(w)));
    });
  });

  describe('admin (creator) actions', () => {
    let shareId, adminToken;
    beforeEach(async () => {
      ({ shareId, adminToken } = await createBill());
    });
    const patch = (body, token = adminToken) =>
      request(app).patch(`/api/bills/${shareId}`).set('X-Admin-Token', token).send(body);

    it('403 without the admin token, or with a wrong one', async () => {
      await request(app).patch(`/api/bills/${shareId}`).send({ locked: true }).expect(403);
      await patch({ locked: true }, 'wrong-token').expect(403);
    });

    it('locking stops joining and claiming, but paying still works', async () => {
      await patch({ locked: true }).expect(200);
      await request(app).post(`/api/bills/${shareId}/people`).send({ name: 'Late' }).expect(409);
      await request(app).post(`/api/bills/${shareId}/claims`).send({ itemId: 'i1', personId: 'p2', claimed: true }).expect(409);
      await request(app).post(`/api/bills/${shareId}/paid`).send({ personId: 'p2', paid: true }).expect(200);

      const res = await patch({ locked: false }).expect(200);
      assert.equal(res.body.bill.locked, false);
    });

    it('the payer cannot mark themselves as paid', async () => {
      // sample bill: Rahul (p1) is the payer
      await request(app).post(`/api/bills/${shareId}/paid`).send({ personId: 'p1', paid: true }).expect(400);
    });

    it('sets the payer (name comes from the person) and the UPI ID', async () => {
      const res = await patch({ payee: { personId: 'p2', upiId: 'priya@ybl' } }).expect(200);
      assert.deepEqual(res.body.bill.payee, { name: 'Priya', upiId: 'priya@ybl', personId: 'p2' });
      await patch({ payee: { upiId: 'bad id' } }).expect(400);
      await patch({ payee: { personId: 'ghost' } }).expect(400);
    });

    it('removing a person also removes their claims and clears them as payer', async () => {
      const res = await request(app)
        .delete(`/api/bills/${shareId}/people/p1`)
        .set('X-Admin-Token', adminToken)
        .expect(200);
      const bill = res.body.bill;
      assert.deepEqual(bill.people.map((p) => p.id), ['p2', 'p3']);
      assert.ok(bill.items.every((i) => !i.claimedBy.includes('p1')));
      assert.equal(bill.payee.personId, '');
    });

    it('only the admin can remove people', async () => {
      await request(app).delete(`/api/bills/${shareId}/people/p1`).expect(403);
    });
  });

  describe('live updates (Socket.io)', () => {
    let server, url;
    before((done) => {
      server = http.createServer(app);
      initRealtime(server);
      server.listen(0, () => {
        url = `http://localhost:${server.address().port}`;
        done();
      });
    });
    after(async () => {
      await closeRealtime();
      await new Promise((r) => server.close(r));
    });

    it('sends the updated bill to everyone viewing it', async () => {
      const { shareId } = await createBill({ people: [] });
      const socket = ioClient(url, { transports: ['websocket'] });
      await new Promise((r) => socket.on('connect', r));
      socket.emit('join', shareId);
      await new Promise((r) => setTimeout(r, 100)); // let the join happen

      const received = new Promise((resolve) => socket.on('bill:updated', resolve));
      await request(url).post(`/api/bills/${shareId}/people`).send({ name: 'Neha' }).expect(201);

      const bill = await received;
      assert.equal(bill.people[0].name, 'Neha');
      socket.disconnect();
    });

    it('does not send updates for other bills', async () => {
      const a = await createBill({ people: [] });
      const b = await createBill({ people: [] });
      const socket = ioClient(url, { transports: ['websocket'] });
      await new Promise((r) => socket.on('connect', r));
      socket.emit('join', a.shareId);
      await new Promise((r) => setTimeout(r, 100));

      let got = false;
      socket.on('bill:updated', () => (got = true));
      await request(url).post(`/api/bills/${b.shareId}/people`).send({ name: 'Other' }).expect(201);
      await new Promise((r) => setTimeout(r, 200));
      assert.equal(got, false);
      socket.disconnect();
    });
  });
});
