import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Ticket } from '../models/Ticket.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const guidePath = path.resolve(scriptDir, '../../../run.md');
const knowledgeUserId = 'system:platform-knowledge';
const seedPrefix = 'platform-knowledge:';

function splitDocument(markdown) {
  const sections = markdown.split(/(?=^## )/m).filter((section) => section.trim());
  const chunks = [];
  for (const section of sections) {
    const heading = section.match(/^## (.+)$/m)?.[1] || 'Frigga Cloud Labs platform guide';
    const body = section.replace(/^## .+\r?\n/, '').trim();
    let current = '';
    for (const paragraph of body.split(/\n\s*\n/)) {
      const next = current ? `${current}\n\n${paragraph}` : paragraph;
      if (next.length > 5000 && current) {
        chunks.push({ heading, content: current });
        current = paragraph;
      } else {
        current = next;
      }
    }
    if (current.trim()) chunks.push({ heading, content: current.trim() });
  }
  return chunks;
}

async function seed() {
  const markdown = await fs.readFile(guidePath, 'utf8');
  const chunks = splitDocument(markdown);
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME });

  const operations = chunks.map(({ heading, content }, index) => {
    const slug = heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90);
    const seedTag = `${seedPrefix}${slug || 'section'}:${index}`;
    const title = `Frigga platform guide: ${heading}`.slice(0, 200);
    const searchableText = `${title}\n${content}`;
    return {
      updateOne: {
        filter: { seed_tag: seedTag },
        update: { $set: {
          record_type: 'knowledge',
          seed_tag: seedTag,
          title,
          description: content.slice(0, 5000),
          embedding: searchableText.slice(0, 12000),
          knowledge_content: content.slice(0, 12000),
          department: 'endpoint',
          severity: 'P4',
          status: 'resolved',
          user_id: knowledgeUserId,
          created_at: new Date().toISOString(),
        }, $unset: { suggestions: 1, resolution_note: 1 } },
        upsert: true,
      },
    };
  });

  if (operations.length) await Ticket.bulkWrite(operations, { ordered: false });
  const activeTags = operations.map((operation) => operation.updateOne.filter.seed_tag);
  await Ticket.deleteMany({
    record_type: 'knowledge',
    user_id: knowledgeUserId,
    seed_tag: { $regex: `^${seedPrefix}`, $nin: activeTags },
  });
  console.log(`Seeded ${chunks.length} platform knowledge chunks from ${guidePath}.`);
  console.log(`Atlas Vector Search will generate/refresh embeddings through '${env.MONGODB_VECTOR_INDEX}'.`);
}

seed()
  .catch((error) => {
    console.error('Platform knowledge seeding failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState) await mongoose.connection.close();
  });
