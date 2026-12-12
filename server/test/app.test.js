import assert from 'node:assert/strict';
import fs from 'node:fs';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('app setup', () => {
  it('sends security headers (helmet)', async () => {
    const res = await request(createApp()).get('/health').expect(200);
    assert.ok(res.headers['content-security-policy']);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-powered-by'], undefined);
  });

  it('rate-limits creating shared bills (when not in test mode)', async () => {
    const saved = { env: process.env.NODE_ENV, limit: process.env.CREATE_RATE_LIMIT };
    process.env.CREATE_RATE_LIMIT = '2';
    const app = createApp();
    process.env.NODE_ENV = 'production';
    try {
      await request(app).post('/api/bills').send({}).expect(400);
      await request(app).post('/api/bills').send({}).expect(400);
      const res = await request(app).post('/api/bills').send({}).expect(429);
      assert.match(res.body.error, /Too many/);
    } finally {
      process.env.NODE_ENV = saved.env;
      if (saved.limit === undefined) delete process.env.CREATE_RATE_LIMIT;
      else process.env.CREATE_RATE_LIMIT = saved.limit;
    }
  });

  const built = fs.existsSync(new URL('../../client/dist/index.html', import.meta.url));
  (built ? describe : describe.skip)('serving the built React app (production)', () => {
    const app = createApp({ serveClient: true });

    it('serves the app for / and for share links', async () => {
      for (const url of ['/', '/b/x7Kp2mQaB1c']) {
        const res = await request(app).get(url).expect(200);
        assert.match(res.text, /<div id="root">/);
        assert.equal(res.headers['cache-control'], 'no-cache');
      }
    });

    it('still returns JSON 404 for unknown API routes', async () => {
      const res = await request(app).get('/api/nope').expect(404);
      assert.ok(res.body.error);
    });

    it('caches hashed assets for a long time', async () => {
      const asset = fs.readdirSync(new URL('../../client/dist/assets/', import.meta.url))[0];
      const res = await request(app).get(`/assets/${asset}`).expect(200);
      assert.match(res.headers['cache-control'], /max-age=31536000/);
    });
  });
});
