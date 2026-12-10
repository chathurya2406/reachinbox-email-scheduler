import fs from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { env } from '../config/env';
import { getDbPool, closeDatabasePool } from '../config/database';
import { logger } from '../utils/logger';

export async function runMigrations(): Promise<void> {
  // Ensure target database exists before opening the pooled connection
  const bootstrapConn = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    timezone: 'Z',
    allowPublicKeyRetrieval: env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL,
  });

  try {
    await bootstrapConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${env.DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await bootstrapConn.end();
  }

  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const rawSql = await fs.readFile(schemaPath, 'utf-8');
  const statements = rawSql
    .split(/;\s*(?:\r?\n|$)/)
    .map((stmt) =>
      stmt
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim()
    )
    .filter((stmt) => stmt.length > 0);

  const pool = getDbPool();
  for (const statement of statements) {
    await pool.query(statement);
  }

  logger.info('Database schema migration completed safely');
}

if (require.main === module) {
  runMigrations()
    .then(async () => {
      await closeDatabasePool();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error({ err }, 'Database migration failed');
      await closeDatabasePool();
      process.exit(1);
    });
}
