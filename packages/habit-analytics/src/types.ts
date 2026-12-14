export interface CompletionTimestamp {
  completedAt: Date;
}

export interface StreakCalculationInput {
  completions: readonly CompletionTimestamp[];
  now: Date;
  weeklyGoal: number;
  precomputedDayIndicesDesc?: readonly number[];
}

export interface StreakCalculationOutput {
  currentStreak: number;
  completedToday: boolean;
  weeklyCompletionRatio: number;
}

export interface AnalyticsHabit {
  id: string;
  title: string;
  frequency: string;
}

export interface HabitCompletionSnapshot {
  totalCompletions: number;
  lastCompletedAt: Date | null;
  uniqueDayIndicesDesc: readonly number[];
}

export interface HabitAnalyticsDataSource {
  findHabitById(id: string): Promise<AnalyticsHabit | null>;
  getHabitCompletionSnapshot(habitId: string): Promise<HabitCompletionSnapshot>;
}

export interface AnalyticsLogger {
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
}

export interface HabitAnalyticsResult {
  habitId: string;
  title: string;
  totalCompletions: number;
  lastCompletedAt: Date | null;
  currentStreak: number;
  completedToday: boolean;
  weeklyCompletionRatio: number;
}

export interface HabitAnalyticsDependencies {
  dataSource: HabitAnalyticsDataSource;
  logger: AnalyticsLogger;
  now?: () => Date;
}

export interface HabitAnalyticsService {
  getAnalytics(habitId: string, overrideNow?: Date): Promise<HabitAnalyticsResult | null>;
}
