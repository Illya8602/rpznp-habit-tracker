import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { PostgresHabitRepository } from '../../src/domain/postgres-habit.repository.js';
import { TEST_DB_URL, truncateBusinessTables } from '../helpers/db-reset.js';

describe('Habits HTTP API E2E', () => {
  const repo = new PostgresHabitRepository(TEST_DB_URL);
  const app = buildApp(repo);

  beforeAll(async () => {
    await repo.init();
    await app.ready();
  });

  beforeEach(async () => {
    await truncateBusinessTables(TEST_DB_URL);
  });

  afterAll(async () => {
    await app.close();
    await repo.close();
  });

  it('executes full habit lifecycle over HTTP and persists data in PostgreSQL', async () => {
    const userId = randomUUID();

    const createRes = await app.inject({
      method: 'POST',
      url: '/habits',
      payload: { userId, title: 'Learn German', frequency: 'daily' },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as { id: string; title: string };
    expect(created.title).toBe('Learn German');

    const storedHabit = await repo.findHabitById(created.id);
    expect(storedHabit?.title).toBe('Learn German');

    const listRes = await app.inject({
      method: 'GET',
      url: `/habits?userId=${userId}`,
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json()).toHaveLength(1);

    const logRes = await app.inject({
      method: 'POST',
      url: `/habits/${created.id}/logs`,
      payload: { notes: '20 flashcards' },
    });
    expect(logRes.statusCode).toBe(201);

    const dupRes = await app.inject({
      method: 'POST',
      url: `/habits/${created.id}/logs`,
    });
    expect(dupRes.statusCode).toBe(409);

    const analyticsRes = await app.inject({
      method: 'GET',
      url: `/habits/${created.id}/analytics`,
    });
    expect(analyticsRes.statusCode).toBe(200);
    const analytics = analyticsRes.json() as {
      totalCompletions: number;
      currentStreak: number;
      completedToday: boolean;
    };
    expect(analytics.totalCompletions).toBe(1);
    expect(analytics.currentStreak).toBe(1);
    expect(analytics.completedToday).toBe(true);
  });

  it('rejects invalid request payload via Fastify JSON schema validation with 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/habits',
      payload: { userId: 'not-a-uuid', title: '', frequency: 'yearly' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('returns 404 when logging completion for non-existent habit', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/habits/${randomUUID()}/logs`,
    });
    expect(res.statusCode).toBe(404);
  });

  it('handles real TCP socket HTTP requests via app.listen() and fetch()', async () => {
    const socketRepo = new PostgresHabitRepository(TEST_DB_URL);
    const socketApp = buildApp(socketRepo);
    await socketRepo.init();
    const baseUrl = await socketApp.listen({ port: 0, host: '127.0.0.1' });

    try {
      const userId = randomUUID();
      const createRes = await fetch(`${baseUrl}/habits`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId, title: 'Real Socket Workout', frequency: 'daily' }),
      });
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as { id: string };

      const healthRes = await fetch(`${baseUrl}/health`);
      expect(healthRes.status).toBe(200);

      const analyticsRes = await fetch(`${baseUrl}/habits/${created.id}/analytics`);
      expect(analyticsRes.status).toBe(200);
    } finally {
      await socketApp.close();
      await socketRepo.close();
    }
  });
});
