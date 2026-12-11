import fs from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { env } from '../config/env';
import { closeDatabasePool, getDbConnectionConfig, getDbPool } from '../config/database';
import { logger } from '../utils/logger';

async function resolveSchemaPath(): Promise<string> {
  const localPath = path.resolve(__dirname, 'schema.sql');
  try {
    await fs.access(localPath);
    return localPath;
  } catch {
    return path.resolve(__dirname, '../../src/db/schema.sql');
  }
}

export async function runMigrations(): Promise<void> {
  const dbConfig = getDbConnectionConfig();

  // Ensure target database exists before opening the pooled connection
  try {
    const bootstrapConn = await mysql.createConnection({
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.user,
      password: dbConfig.password,
      timezone: 'Z',
      allowPublicKeyRetrieval: env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL,
    });

    try {
      await bootstrapConn.query(
        `CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
    } finally {
      await bootstrapConn.end();
    }
  } catch (err) {
    // Managed databases (e.g., Railway) pre-create the database and may restrict CREATE DATABASE
    logger.warn({ err }, 'Skipping CREATE DATABASE step; assuming target database already exists');
  }

  const schemaPath = await resolveSchemaPath();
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
