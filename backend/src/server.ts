import http from 'node:http';
import { createApp } from './app';
import { closeDatabasePool, testDatabaseConnection } from './config/database';
import { env } from './config/env';
import { closeRedisClient, testRedisConnection } from './config/redis';
import { runMigrations } from './db/migrate';
import { closeEmailQueue } from './queues/emailQueue';
import { reconcilePendingJobs } from './services/reconciliationService';
import { logger } from './utils/logger';

async function startServer(): Promise<void> {
  await runMigrations();

  const [dbOk, redisOk] = await Promise.all([testDatabaseConnection(), testRedisConnection()]);
  logger.info({ dbOk, redisOk }, 'Startup dependency check completed');

  if (dbOk && redisOk) {
    await reconcilePendingJobs();
  }

  const app = createApp();
  const server = http.createServer(app);

  server.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, env: env.NODE_ENV, docsUrl: `http://localhost:${env.PORT}/api/docs` },
      'ReachInbox Email Scheduler API server listening'
    );
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Graceful API shutdown initiated');

    server.close(async () => {
      try {
        await closeEmailQueue();
        await closeRedisClient();
        await closeDatabasePool();
        logger.info('API server shut down cleanly');
        process.exit(0);
      } catch (err) {
        logger.error({ err }, 'Error during API server shutdown');
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch((err) => {
  logger.fatal({ err }, 'Failed to start API server');
  process.exit(1);
});
