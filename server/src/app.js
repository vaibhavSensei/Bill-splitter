import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { dbStatus } from './config/db.js';
import { splitRouter } from './routes/split.routes.js';
import { billsRouter } from './routes/bills.routes.js';
import { receiptsRouter } from './routes/receipts.routes.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

const CLIENT_DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');

// Builds the Express app. Kept separate from index.js (which starts the
// server) so tests can import the app without opening a port.
export function createApp({ serveClient = process.env.SERVE_CLIENT === '1' } = {}) {
  const app = express();

  // Behind a hosting proxy (Render, Railway...), trust its X-Forwarded-For so
  // rate limits see each user's real IP instead of the proxy's.
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  app.disable('x-powered-by');

  // Security headers. The CSP allows what the app needs: QR codes as data:
  // images, and the live-update WebSocket.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'img-src': ["'self'", 'data:'],
          'connect-src': ["'self'", 'ws:', 'wss:'],
        },
      },
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (req, res) => {
    res.json({ ok: true, db: dbStatus() });
  });

  // a general limit on all API calls (generous: a group tapping items is chatty)
  const limit = (perMinute, minutes = 1) =>
    rateLimit({
      windowMs: minutes * 60 * 1000,
      limit: perMinute,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: 'Too many requests, please slow down.' },
      skip: () => process.env.NODE_ENV === 'test', // tests make many calls quickly
    });
  app.use('/api', limit(Number(process.env.API_RATE_LIMIT ?? 600)));
  // creating shared bills is cheap to spam, so it's limited separately
  app.post('/api/bills', limit(Number(process.env.CREATE_RATE_LIMIT ?? 30), 10));

  app.use('/api/split', splitRouter);
  app.use('/api/bills', billsRouter);
  app.use('/api/receipts', receiptsRouter);

  // PRODUCTION: one server serves both the API and the built React app.
  if (serveClient) {
    if (!fs.existsSync(path.join(CLIENT_DIST, 'index.html'))) {
      throw new Error(`SERVE_CLIENT=1 but ${CLIENT_DIST} has no build. Run: npm run build --prefix client`);
    }
    // hashed file names (assets/index-AbC123.js) never change, so cache them for a year
    app.use('/assets', express.static(path.join(CLIENT_DIST, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(CLIENT_DIST, { index: false }));
    // any other page (/, /b/<shareId>) -> the React app, which reads the URL itself
    app.get(/^\/(?!api\/|socket\.io\/|health$).*/, (_req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
