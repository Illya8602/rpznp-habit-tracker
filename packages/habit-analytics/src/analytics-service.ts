import { calculateHabitStreak } from './streak-calculator.js';
import {
  HabitAnalyticsDependencies,
  HabitAnalyticsResult,
  HabitAnalyticsService,
} from './types.js';

export function createHabitAnalyticsService(
  deps: HabitAnalyticsDependencies,
): HabitAnalyticsService {
  const clock = deps.now ?? (() => new Date());

  return {
    async getAnalytics(habitId: string, overrideNow?: Date): Promise<HabitAnalyticsResult | null> {
      deps.logger.info({ habitId }, 'Calculating habit analytics');

      const habit = await deps.dataSource.findHabitById(habitId);
      if (!habit) {
        return null;
      }

      const snapshot = await deps.dataSource.getHabitCompletionSnapshot(habitId);
      const weeklyGoal = habit.frequency === 'daily' ? 7 : 1;
      const now = overrideNow ?? clock();

      const streakStats = calculateHabitStreak({
        completions: [],
        precomputedDayIndicesDesc: snapshot.uniqueDayIndicesDesc,
        now,
        weeklyGoal,
      });

      return {
        habitId: habit.id,
        title: habit.title,
        totalCompletions: snapshot.totalCompletions,
        lastCompletedAt: snapshot.lastCompletedAt,
        ...streakStats,
      };
    },
  };
}
