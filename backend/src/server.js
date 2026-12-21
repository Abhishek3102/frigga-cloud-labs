import app from './app.js';
import { env } from './config/env.js';
import { connectToMongo, closeMongoConnection } from './config/db.js';
// Qdrant initialization is disabled; Atlas Vector Search handles ticket embeddings.
// import { initQdrant } from './config/qdrant.js';
import { startSweeper } from './services/sweeper.js';

const port = Number(env.PORT) || 8000;

async function startServer() {
  await connectToMongo();
  // await initQdrant();
  startSweeper();

  const server = app.listen(port, () => {
    console.log(`Express Service Desk API listening on port ${port} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal) => {
    console.log(`\n${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      await closeMongoConnection();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
