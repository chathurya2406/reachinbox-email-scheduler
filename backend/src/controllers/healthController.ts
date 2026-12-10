import { Request, Response } from 'express';
import { testDatabaseConnection } from '../config/database';
import { testRedisConnection } from '../config/redis';
import { getQueueJobCounts } from '../queues/emailQueue';

export async function healthCheckHandler(_req: Request, res: Response): Promise<void> {
  const [mysqlOk, redisOk] = await Promise.all([testDatabaseConnection(), testRedisConnection()]);
  const queueCounts = redisOk
    ? await getQueueJobCounts()
    : { waiting: 0, delayed: 0, active: 0, completed: 0, failed: 0, pendingJobs: 0 };

  const healthy = mysqlOk && redisOk;

  res.status(healthy ? 200 : 503).json({
    success: healthy,
    status: healthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    services: {
      api: 'up',
      mysql: mysqlOk ? 'up' : 'down',
      redis: redisOk ? 'up' : 'down',
    },
    queue: queueCounts,
  });
}
