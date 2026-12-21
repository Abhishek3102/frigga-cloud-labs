import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  PORT: z.string().default('8000'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),

  // Clerk
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().optional().default(''),
  CLERK_SECRET_KEY: z.string().optional().default(''),

  // Gemini
  GEMINI_API_KEY: z.string().min(1, 'GEMINI_API_KEY is required'),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),

  // MongoDB
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  MONGODB_DB_NAME: z.string().default('service_desk'),
  MONGODB_VECTOR_INDEX: z.string().default('autoembed_index'),

  // Upstash Redis
  UPSTASH_REDIS_REST_URL: z.string().optional().default(''),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional().default(''),
  // BullMQ uses the Redis wire protocol; REST credentials above are not interchangeable.
  REDIS_URL: z.string().optional().default(''),
  QUEUE_WORKER_ENABLED: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),

  // Jira
  JIRA_API_TOKEN: z.string().optional().default(''),
  JIRA_USER_EMAIL: z.string().optional().default(''),
  JIRA_DOMAIN: z.string().optional().default(''),
  JIRA_PROJECT_KEY: z.string().optional().default(''),
  JIRA_WEBHOOK_SECRET: z.string().optional().default(''),
  ALERTS_WEBHOOK_SECRET: z.string().optional().default(''),
  SLACK_WEBHOOK_URL: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

if (parsed.data.NODE_ENV === 'production' && !parsed.data.JIRA_WEBHOOK_SECRET) {
  console.error('FATAL: JIRA_WEBHOOK_SECRET must be set in production');
  process.exit(1);
}

export const env = parsed.data;
