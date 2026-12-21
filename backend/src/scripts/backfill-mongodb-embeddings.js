import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Ticket } from '../models/Ticket.js';

async function backfill() {
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME });
  let updated = 0;
  const cursor = Ticket.find({ $or: [{ embedding: { $exists: false } }, { embedding: '' }] })
    .select('title description issue suggestions resolution_note')
    .cursor();
  let batch = [];
  for await (const ticket of cursor) {
    const embedding = [ticket.title, ticket.description || ticket.issue, ticket.suggestions, ticket.resolution_note]
      .filter((part) => typeof part === 'string' && part.trim())
      .join('\n');
    batch.push({ updateOne: { filter: { _id: ticket._id }, update: { $set: { embedding } } } });
    if (batch.length >= 250) {
      const result = await Ticket.bulkWrite(batch, { ordered: false });
      updated += result.modifiedCount;
      batch = [];
    }
  }
  if (batch.length) {
    const result = await Ticket.bulkWrite(batch, { ordered: false });
    updated += result.modifiedCount;
  }
  console.log(`Backfilled MongoDB vector-search text on ${updated} tickets.`);
  console.log(`Atlas will refresh index '${env.MONGODB_VECTOR_INDEX}' asynchronously.`);
}

backfill()
  .catch((error) => {
    console.error('MongoDB vector-search backfill failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState) await mongoose.connection.close();
  });
