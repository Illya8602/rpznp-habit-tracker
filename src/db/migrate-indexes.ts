import pg from 'pg';
import { logger } from '../shared/logger.js';

const { Pool } = pg;

export async function runConcurrentIndexMigrations(connectionString?: string): Promise<void> {
  const pool = new Pool({
    connectionString:
      connectionString ||
      process.env.DATABASE_URL ||
      'postgres://postgres:postgres_password@localhost:5435/habit_tracker',
  });

  try {
    await pool.query(
      'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_habits_user_id ON habits (user_id);',
    );
    await pool.query(
      'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_habit_logs_habit_completed ON habit_logs (habit_id, completed_at);',
    );
    await pool.query(
      "CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS idx_habit_logs_unique_daily ON habit_logs (habit_id, ((completed_at AT TIME ZONE 'UTC')::date));",
    );
    logger.info('Non-blocking concurrent index migrations applied successfully');
  } finally {
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runConcurrentIndexMigrations().catch((err) => {
    logger.error(err, 'Concurrent index migration failed');
    process.exit(1);
  });
}
