import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  MYSQL_URL: z.string().optional().default(''),
  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().min(1).default('reachinbox'),
  DB_PASSWORD: z.string().default('reachinbox_password'),
  DB_NAME: z.string().min(1).default('reachinbox_scheduler'),
  DB_POOL_LIMIT: z.coerce.number().int().min(1).max(100).default(10),
  DB_ALLOW_PUBLIC_KEY_RETRIEVAL: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val.toLowerCase() === 'true'),

  REDIS_URL: z.string().optional().default(''),
  REDIS_HOST: z.string().min(1).default('127.0.0.1'),
  REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),
  REDIS_PASSWORD: z.string().optional().default(''),
  REDIS_DB: z.coerce.number().int().min(0).max(15).default(0),

  EMAIL_QUEUE_NAME: z.string().min(1).default('email-delivery-queue'),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  EMAIL_MAX_RETRIES: z.coerce.number().int().min(1).max(10).default(3),
  EMAIL_BACKOFF_MS: z.coerce.number().int().min(500).max(300000).default(5000),

  ETHEREAL_HOST: z.string().default('smtp.ethereal.email'),
  ETHEREAL_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  ETHEREAL_USER: z.string().optional().default(''),
  ETHEREAL_PASS: z.string().optional().default(''),
  EMAIL_FROM: z.string().min(1).default('ReachInbox Scheduler <no-reply@reachinbox.test>'),

  SIMULATE_SMTP_FAILURE: z
    .string()
    .optional()
    .default('false')
    .transform((val) => val.toLowerCase() === 'true'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
