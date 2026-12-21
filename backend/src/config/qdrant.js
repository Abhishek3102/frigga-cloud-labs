/*
 * Qdrant has been disabled. Atlas Vector Search now uses the MongoDB
 * `tickets.embedding` field and the `MONGODB_VECTOR_INDEX` index instead.
 * Keep this file as a reference only; no backend module imports it.
 *
 * import { QdrantClient } from '@qdrant/js-client-rest';
 * import { env } from './env.js';
 *
 * let qdrantClient = null;
 * if (env.QDRANT_URL && env.QDRANT_API_KEY) {
 *   qdrantClient = new QdrantClient({
 *     url: env.QDRANT_URL,
 *     apiKey: env.QDRANT_API_KEY,
 *     checkCompatibility: false,
 *   });
 * }
 *
 * export function getQdrant() { return qdrantClient; }
 * export async function initQdrant() {
 *   if (!qdrantClient) return;
 *   const { collections } = await qdrantClient.getCollections();
 *   const names = collections.map((collection) => collection.name);
 *   for (const collectionName of ['ticket_embeddings', 'kb_embeddings']) {
 *     if (!names.includes(collectionName)) {
 *       await qdrantClient.createCollection(collectionName, {
 *         vectors: { size: 768, distance: 'Cosine' },
 *       });
 *     }
 *   }
 * }
 */
