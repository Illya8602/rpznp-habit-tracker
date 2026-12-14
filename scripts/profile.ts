/* eslint-disable no-console */
import { Session } from 'node:inspector/promises';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import { PostgresHabitRepository } from '../src/domain/postgres-habit.repository.js';

const { Pool } = pg;
const DB_URL =
  process.env.TEST_DATABASE_URL ||
  'postgres://postgres:postgres_password@localhost:5436/habit_tracker_test';

async function main() {
  const pool = new Pool({ connectionString: DB_URL });
  const repo = new PostgresHabitRepository(DB_URL);
  await repo.init();

  const habitRes = await pool.query(
    `SELECT habit_id FROM habit_logs GROUP BY habit_id ORDER BY COUNT(*) DESC LIMIT 1`,
  );
  let targetHabitId: string;
  if (habitRes.rows.length > 0) {
    targetHabitId = habitRes.rows[0].habit_id as string;
  } else {
    targetHabitId = randomUUID();
    await pool.query(
      `INSERT INTO habits (id, user_id, title, frequency) VALUES ($1, $2, 'Profile Habit', 'daily')`,
      [targetHabitId, randomUUID()],
    );
  }

  const app = buildApp(repo);
  const url = await app.listen({ port: 0, host: '127.0.0.1' });

  const session = new Session();
  session.connect();
  const eld = monitorEventLoopDelay({ resolution: 10 });
  eld.enable();

  await session.post('Profiler.enable');
  await session.post('Profiler.start');

  const wallStart = performance.now();
  const cpuStart = process.cpuUsage();

  const totalRequests = 400;
  const concurrency = 20;
  for (let batch = 0; batch < totalRequests / concurrency; batch++) {
    await Promise.all(
      Array.from({ length: concurrency }, () => fetch(`${url}/habits/${targetHabitId}/analytics`)),
    );
  }

  const cpuDiff = process.cpuUsage(cpuStart);
  const wallMs = performance.now() - wallStart;
  const { profile } = await session.post('Profiler.stop');
  eld.disable();
  session.disconnect();

  const userCpuMs = cpuDiff.user / 1000;
  const sysCpuMs = cpuDiff.system / 1000;
  const totalCpuMs = userCpuMs + sysCpuMs;
  const ioWaitMs = Math.max(0, wallMs - totalCpuMs);

  const hotFunctions = profile.nodes
    .filter((n) => (n.hitCount || 0) > 0 && n.callFrame.functionName)
    .sort((a, b) => (b.hitCount || 0) - (a.hitCount || 0))
    .slice(0, 6)
    .map((n) => `${n.callFrame.functionName} (hits=${n.hitCount})`);

  console.log('=== CPU & Event Loop Profile (400 x GET /habits/:id/analytics) ===');
  console.log(`Wall time: ${wallMs.toFixed(1)}ms`);
  console.log(
    `CPU time: ${totalCpuMs.toFixed(1)}ms (user=${userCpuMs.toFixed(1)}ms, sys=${sysCpuMs.toFixed(1)}ms) vs I/O & DB wait: ${ioWaitMs.toFixed(1)}ms`,
  );
  console.log(
    `Event Loop Delay: p50=${(eld.percentile(50) / 1e6).toFixed(2)}ms | p99=${(eld.percentile(99) / 1e6).toFixed(2)}ms`,
  );
  console.log(`RSS Memory: ${(process.memoryUsage().rss / 1024 / 1024).toFixed(1)}MB`);
  console.log(`Top V8 CPU Hotspots: ${hotFunctions.join(', ') || 'I/O bound (minimal JS ticks)'}`);

  await app.close();
  await repo.close();
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
