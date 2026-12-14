/* eslint-disable no-console */
import { randomUUID } from 'node:crypto';
import autocannon from 'autocannon';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import { PostgresHabitRepository } from '../src/domain/postgres-habit.repository.js';

const { Pool } = pg;
const DB_URL =
  process.env.TEST_DATABASE_URL ||
  'postgres://postgres:postgres_password@localhost:5436/habit_tracker_test';

async function seedDataset(pool: pg.Pool) {
  await pool.query('TRUNCATE TABLE habit_logs, habits RESTART IDENTITY CASCADE;');
  await pool.query('DROP INDEX IF EXISTS idx_habits_user_id;');
  await pool.query('DROP INDEX IF EXISTS idx_habit_logs_habit_completed;');

  const userId = randomUUID();
  const targetHabitId = randomUUID();
  const mixIds: string[] = [];

  await pool.query(
    `INSERT INTO habits (id, user_id, title, frequency, created_at)
     VALUES ($1, $2, 'Deep Work', 'daily', NOW() - INTERVAL '1600 days')`,
    [targetHabitId, userId],
  );

  for (let i = 0; i < 499; i++) {
    const hId = randomUUID();
    if (i < 200) mixIds.push(hId);
    await pool.query(
      `INSERT INTO habits (id, user_id, title, frequency) VALUES ($1, $2, $3, 'daily')`,
      [hId, i < 100 ? userId : randomUUID(), `Habit #${i}`],
    );
  }

  await pool.query(
    `INSERT INTO habit_logs (id, habit_id, completed_at, notes)
     SELECT gen_random_uuid(), $1, NOW() - (gs || ' days')::interval, 'Log ' || gs
     FROM generate_series(1, 1500) AS gs`,
    [targetHabitId],
  );

  await pool.query(
    `INSERT INTO habit_logs (id, habit_id, completed_at, notes)
     SELECT gen_random_uuid(),
            (SELECT id FROM habits WHERE id <> $1 OFFSET (gs % 499) LIMIT 1),
            NOW() - ((gs % 365 + 2) || ' days')::interval,
            'Bulk ' || gs
     FROM generate_series(1, 23500) AS gs`,
    [targetHabitId],
  );

  const cnt = await pool.query('SELECT COUNT(*)::int AS c FROM habit_logs');
  return { userId, targetHabitId, mixIds, totalLogs: cnt.rows[0].c as number };
}

const runBench = (opts: autocannon.Options) =>
  new Promise<autocannon.Result>((res, rej) =>
    autocannon(opts, (err, r) => (err ? rej(err) : res(r))),
  );

function logStats(tag: string, r: autocannon.Result) {
  const rss = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
  const lat = r.latency as unknown as Record<string, number>;
  console.log(
    `${tag}: RPS=${r.requests.average.toFixed(1)} | p50=${r.latency.p50}ms | p95=${lat.p95 ?? lat.p97_5}ms | p99=${r.latency.p99}ms | err=${r.errors} | RSS=${rss}MB`,
  );
}

async function main() {
  const pool = new Pool({ connectionString: DB_URL });
  const repo = new PostgresHabitRepository(DB_URL);
  await repo.init();

  const { userId, targetHabitId, mixIds, totalLogs } = await seedDataset(pool);
  console.log(`Seeded: 500 habits, ${totalLogs} habit_logs`);

  console.log('\n=== EXPLAIN ANALYZE (Analytics Query) ===');
  const ex1 = await pool.query(
    'EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM habit_logs WHERE habit_id = $1',
    [targetHabitId],
  );
  ex1.rows.forEach((r) => console.log(r['QUERY PLAN']));

  const app = buildApp(repo);
  const url = await app.listen({ port: 0, host: '127.0.0.1' });

  try {
    console.log('\n=== Scenario 1: Read-Heavy (GET /habits + GET /habits/:id/analytics) ===');
    const r1 = await runBench({
      url,
      connections: 25,
      duration: 5,
      requests: [
        { method: 'GET', path: `/habits?userId=${userId}` },
        { method: 'GET', path: `/habits/${targetHabitId}/analytics` },
      ],
    });
    const r2 = await runBench({
      url,
      connections: 25,
      duration: 5,
      requests: [
        { method: 'GET', path: `/habits?userId=${userId}` },
        { method: 'GET', path: `/habits/${targetHabitId}/analytics` },
      ],
    });
    logStats('Run #1', r1);
    logStats('Run #2', r2);

    console.log('\n=== Scenario 2: Mixed Traffic (+ POST /habits/:id/logs) ===');
    let i = 0;
    const m1 = await runBench({
      url,
      connections: 25,
      duration: 5,
      requests: [
        { method: 'GET', path: `/habits/${targetHabitId}/analytics` },
        {
          method: 'POST',
          path: `/habits/${mixIds[0]}/logs`,
          headers: { 'content-type': 'application/json' },
          body: '{"notes":"load"}',
          setupRequest: (req) => {
            req.path = `/habits/${mixIds[i++ % mixIds.length]}/logs`;
            return req;
          },
        },
      ],
    });
    logStats('Mixed Run #1', m1);
  } finally {
    await app.close();
    await repo.close();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
