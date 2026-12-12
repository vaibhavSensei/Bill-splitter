import 'dotenv/config';
import http from 'node:http';
import { createApp } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { initRealtime, closeRealtime } from './realtime.js';
import { warmUpOcr, stopOcr } from './receipt/ocr.js';

const PORT = process.env.PORT || 4000;

try {
  await connectDB(process.env.MONGODB_URI);
} catch (err) {
  console.error('Could not connect to MongoDB:', err.message);
  process.exit(1);
}

// Express handles normal requests; Socket.io shares the same port for live updates.
const server = http.createServer(createApp());
initRealtime(server);

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  if (process.env.SERVE_CLIENT === '1') console.log('Serving the built React app too');
  // load the OCR model in the background, so the first scan is quick
  if (process.env.OCR_WARMUP !== '0') warmUpOcr();
});

// Clean shutdown (Ctrl+C, or the host stopping the app)
async function shutdown(signal) {
  console.log(`${signal} received, shutting down...`);
  server.close();
  await Promise.allSettled([closeRealtime(), stopOcr(), disconnectDB()]);
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
