import express from 'express';
import { dbStatus } from './config/db.js';
import { splitRouter } from './routes/split.routes.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

// Builds the Express app. Kept separate from index.js (which starts the
// server) so tests can import the app without opening a port.
export function createApp() {
  const app = express();

  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (req, res) => {
    res.json({ ok: true, db: dbStatus() });
  });

  app.use('/api/split', splitRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
