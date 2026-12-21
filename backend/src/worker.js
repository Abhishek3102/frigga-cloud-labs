import { connectToMongo, closeMongoConnection } from './config/db.js';
import { closeQueue, isDurableQueueConfigured, startQueueWorkers } from './services/jobQueue.js';

async function startWorkerService() {
  if (!isDurableQueueConfigured()) {
    throw new Error('REDIS_URL is required for the dedicated BullMQ worker service');
  }
  await connectToMongo();
  startQueueWorkers();
  console.log('Frigga BullMQ workers started.');
  let closing = false;
  const shutdown = async (signal) => {
    if (closing) return;
    closing = true;
    console.log(`${signal} received; stopping workers.`);
    await closeQueue();
    await closeMongoConnection();
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startWorkerService().catch((error) => {
  console.error('Could not start worker service:', error.message);
  process.exit(1);
});
