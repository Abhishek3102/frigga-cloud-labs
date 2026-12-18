import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectToMongo() {
  try {
    await mongoose.connect(env.MONGODB_URI, {
      dbName: env.MONGODB_DB_NAME,
      serverSelectionTimeoutMS: 10000,
    });
    console.log(`Connected to MongoDB (db: ${env.MONGODB_DB_NAME})`);
  } catch (error) {
    console.error('MongoDB connection error:', error.message);
    throw error;
  }
}

export async function closeMongoConnection() {
  await mongoose.connection.close();
  console.log('Closed MongoDB connection');
}
