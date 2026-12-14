import { describe, expect, it, vi } from 'vitest';
import {
  calculateHabitStreak,
  createHabitAnalyticsService,
  HabitAnalyticsDataSource,
  AnalyticsLogger,
  toUtcDayIndex,
} from '../../packages/habit-analytics/src/index.js';

describe('calculateHabitStreak (precomputedDayIndicesDesc fast path)', () => {
  it('computes streak, completedToday, and 7-day ratio from precomputed descending day indices while skipping future days', () => {
    const now = new Date('2026-11-20T12:00:00.000Z');
    const todayIdx = toUtcDayIndex(now);

    const res = calculateHabitStreak({
      completions: [],
      precomputedDayIndicesDesc: [
        todayIdx + 2, // future date — should be skipped
        todayIdx + 1, // future date — should be skipped
        todayIdx,
        todayIdx - 1,
        todayIdx - 2,
        todayIdx - 6, // inside 7-day window [todayIdx - 6 .. todayIdx]
        todayIdx - 7, // outside 7-day window
      ],
      now,
      weeklyGoal: 7,
    });

    expect(res.completedToday).toBe(true);
    expect(res.currentStreak).toBe(3);
    expect(res.weeklyCompletionRatio).toBeCloseTo(4 / 7, 5);
  });

  it('returns zeros when precomputedDayIndicesDesc is empty or contains only future days', () => {
    const now = new Date('2026-11-20T12:00:00.000Z');
    const todayIdx = toUtcDayIndex(now);

    expect(
      calculateHabitStreak({
        completions: [],
        precomputedDayIndicesDesc: [],
        now,
        weeklyGoal: 5,
      }),
    ).toEqual({ currentStreak: 0, completedToday: false, weeklyCompletionRatio: 0 });

    expect(
      calculateHabitStreak({
        completions: [],
        precomputedDayIndicesDesc: [todayIdx + 1],
        now,
        weeklyGoal: 5,
      }),
    ).toEqual({ currentStreak: 0, completedToday: false, weeklyCompletionRatio: 0 });
  });
});

describe('createHabitAnalyticsService (Dependency Injection)', () => {
  const createMockLogger = (): AnalyticsLogger => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  });

  it('returns null and logs lookup when habit does not exist in injected dataSource', async () => {
    const logger = createMockLogger();
    const dataSource: HabitAnalyticsDataSource = {
      findHabitById: vi.fn().mockResolvedValue(null),
      getHabitCompletionSnapshot: vi.fn(),
    };

    const service = createHabitAnalyticsService({ dataSource, logger });
    const result = await service.getAnalytics('missing-habit-id');

    expect(result).toBeNull();
    expect(logger.info).toHaveBeenCalledWith(
      { habitId: 'missing-habit-id' },
      'Calculating habit analytics',
    );
    expect(dataSource.getHabitCompletionSnapshot).not.toHaveBeenCalled();
  });

  it('uses injected clock, dataSource snapshot, and weekly goal mapping without DB or HTTP framework', async () => {
    const logger = createMockLogger();
    const fixedNow = new Date('2026-11-20T10:00:00.000Z');
    const todayIdx = toUtcDayIndex(fixedNow);
    const lastCompletedAt = new Date('2026-11-20T09:15:00.000Z');

    const dataSource: HabitAnalyticsDataSource = {
      findHabitById: vi.fn().mockResolvedValue({
        id: 'habit-1',
        title: 'Read 30 pages',
        frequency: 'weekly',
      }),
      getHabitCompletionSnapshot: vi.fn().mockResolvedValue({
        totalCompletions: 12,
        lastCompletedAt,
        uniqueDayIndicesDesc: [todayIdx, todayIdx - 7],
      }),
    };

    const service = createHabitAnalyticsService({
      dataSource,
      logger,
      now: () => fixedNow,
    });

    const result = await service.getAnalytics('habit-1');

    expect(result).toEqual({
      habitId: 'habit-1',
      title: 'Read 30 pages',
      totalCompletions: 12,
      lastCompletedAt,
      currentStreak: 1,
      completedToday: true,
      weeklyCompletionRatio: 1,
    });
  });
});
