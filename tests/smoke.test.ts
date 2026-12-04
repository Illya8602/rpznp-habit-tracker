import { describe, expect, it } from 'vitest';
import { getAppInfo } from '../src/index.js';
import { buildApp } from '../src/app.js';
import { InMemoryHabitRepository } from '../src/domain/in-memory-habit.repository.js';

describe('Application Smoke Test', () => {
  it('should initialize and return valid app info', () => {
    const info = getAppInfo();
    expect(info.name).toBe('habit-tracker-api');
    expect(info.status).toBe('ok');
    expect(typeof info.commit).toBe('string');
  });

  it('should expose /health and /version endpoints', async () => {
    const app = buildApp(new InMemoryHabitRepository());

    const healthRes = await app.inject({ method: 'GET', url: '/health' });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.json()).toEqual({ status: 'ok', db: 'ok' });

    const versionRes = await app.inject({ method: 'GET', url: '/version' });
    expect(versionRes.statusCode).toBe(200);
    expect(versionRes.json()).toMatchObject({
      name: 'habit-tracker-api',
      version: '0.1.0',
      status: 'ok',
    });
  });
});
