// Loads data/sample-bill.json into MongoDB so we have something to work with.
// Run: npm run seed   (safe to run again: it replaces the same sample bill)
import 'dotenv/config';
import fs from 'fs';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { Bill } from '../src/models/Bill.model.js';
import { toRupees } from '../src/models/bill.js';

const sample = JSON.parse(
  fs.readFileSync(new URL('../data/sample-bill.json', import.meta.url), 'utf8')
);
delete sample.id; // MongoDB gives the bill its own _id

try {
  await connectDB(process.env.MONGODB_URI);

  const bill = await Bill.findOneAndReplace(
    { merchant: sample.merchant, date: sample.date },
    sample,
    { upsert: true, new: true, runValidators: true }
  );

  console.log(`Seeded bill ${bill._id}: ${bill.merchant}, ` +
    `${bill.items.length} items, ${bill.people.length} people, ` +
    `total Rs ${toRupees(bill.totalPaise)}`);
} catch (err) {
  console.error('Seed failed:', err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
