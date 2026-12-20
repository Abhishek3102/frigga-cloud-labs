import { QdrantClient } from '@qdrant/js-client-rest';
import { env } from './env.js';

let qdrantClient = null;

if (env.QDRANT_URL && env.QDRANT_API_KEY) {
  qdrantClient = new QdrantClient({
    url: env.QDRANT_URL,
    apiKey: env.QDRANT_API_KEY,
    checkCompatibility: false,
  });
}

export function getQdrant() {
  return qdrantClient;
}

export async function initQdrant() {
  if (!qdrantClient) {
    console.warn('Qdrant not configured, skipping collection initialization.');
    return;
  }

  try {
    const { collections } = await qdrantClient.getCollections();
    const names = collections.map((c) => c.name);

    for (const collectionName of ['ticket_embeddings', 'kb_embeddings']) {
      if (!names.includes(collectionName)) {
        await qdrantClient.createCollection(collectionName, {
          vectors: { size: 768, distance: 'Cosine' },
        });
      }
    }
    console.log('Qdrant collections ready');
  } catch (error) {
    console.error('Qdrant initialization warning:', error.message);
  }
}
