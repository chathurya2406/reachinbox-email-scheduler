import Redis, { RedisOptions } from 'ioredis';
import { env } from './env';
import { logger } from '../utils/logger';

export function getRedisConnectionOptions(): RedisOptions {
  if (env.REDIS_URL) {
    const parsed = new URL(env.REDIS_URL);
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 6379),
      username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      tls: parsed.protocol === 'rediss:' ? {} : undefined,
      // Required by BullMQ so blocking commands do not fail after max retries
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      retryStrategy(times: number) {
        return Math.min(times * 200, 5000);
      },
    };
  }

  return {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD || undefined,
    db: env.REDIS_DB,
    // Required by BullMQ so blocking commands do not fail after max retries
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    retryStrategy(times: number) {
      return Math.min(times * 200, 5000);
    },
  };
}

let sharedRedisClient: Redis | null = null;

export function getRedisClient(): Redis {
  if (!sharedRedisClient) {
    sharedRedisClient = new Redis(getRedisConnectionOptions());
    sharedRedisClient.on('error', (err) => {
      logger.error({ err }, 'Redis client error');
    });
  }
  return sharedRedisClient;
}

export async function testRedisConnection(): Promise<boolean> {
  try {
    const client = getRedisClient();
    const res = await client.ping();
    return res === 'PONG';
  } catch (error) {
    logger.error({ err: error }, 'Redis health check failed');
    return false;
  }
}

export async function closeRedisClient(): Promise<void> {
  if (sharedRedisClient) {
    await sharedRedisClient.quit();
    sharedRedisClient = null;
    logger.info('Shared Redis client closed');
  }
}
