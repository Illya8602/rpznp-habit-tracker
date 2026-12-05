import pg from 'pg';
import { logger } from '../shared/logger.js';

const { Pool } = pg;

export async function runSchemaMigrations(connectionString?: string): Promise<void> {
  const pool = new Pool({
    connectionString:
      connectionString ||
      process.env.DATABASE_URL ||
      'postgres://postgres:postgres_password@localhost:5435/habit_tracker',
  });

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS habits (
        id UUID PRIMARY KEY,
        user_id UUID NOT NULL,
        title VARCHAR(255) NOT NULL,
        frequency VARCHAR(50) NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS habit_logs (
        id UUID PRIMARY KEY,
        habit_id UUID NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
        completed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        notes TEXT
      );
    `);
    logger.info('Schema migrations applied successfully');
  } finally {
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runSchemaMigrations().catch((err) => {
    logger.error(err, 'Schema migration failed');
    process.exit(1);
  });
}
