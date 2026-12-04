import pg from 'pg';
import { logger } from '../shared/logger.js';

const { Pool } = pg;

export async function runSeed(connectionString?: string): Promise<void> {
  const pool = new Pool({
    connectionString:
      connectionString ||
      process.env.DATABASE_URL ||
      'postgres://postgres:postgres_password@localhost:5435/habit_tracker',
  });

  try {
    await pool.query(`
      INSERT INTO habits (id, user_id, title, frequency)
      VALUES (
        '11111111-1111-1111-1111-111111111111',
        '22222222-2222-2222-2222-222222222222',
        'Morning Run',
        'daily'
      )
      ON CONFLICT (id) DO NOTHING;
    `);
    logger.info('Seed data applied successfully');
  } finally {
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runSeed().catch((err) => {
    logger.error(err, 'Seed failed');
    process.exit(1);
  });
}
