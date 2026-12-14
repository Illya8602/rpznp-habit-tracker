import { StreakCalculationInput, StreakCalculationOutput } from './types.js';

const MS_PER_DAY = 86_400_000;

export function toUtcDayIndex(date: Date): number {
  const utcMidnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor(utcMidnight / MS_PER_DAY);
}

function computeFromSortedUniqueDays(
  uniqueDayIndices: readonly number[],
  todayIndex: number,
  weeklyGoal: number,
): StreakCalculationOutput {
  let startIdx = 0;
  while (startIdx < uniqueDayIndices.length && uniqueDayIndices[startIdx] > todayIndex) {
    startIdx += 1;
  }

  const completedToday =
    startIdx < uniqueDayIndices.length && uniqueDayIndices[startIdx] === todayIndex;

  let currentStreak = 0;
  if (startIdx < uniqueDayIndices.length) {
    const latestDay = uniqueDayIndices[startIdx];
    if (todayIndex - latestDay <= 1) {
      currentStreak = 1;
      for (let i = startIdx + 1; i < uniqueDayIndices.length; i += 1) {
        if (uniqueDayIndices[i - 1] - uniqueDayIndices[i] === 1) {
          currentStreak += 1;
        } else {
          break;
        }
      }
    }
  }

  const windowStartIndex = todayIndex - 6;
  let completionsInLast7Days = 0;
  for (let i = startIdx; i < uniqueDayIndices.length; i += 1) {
    if (uniqueDayIndices[i] >= windowStartIndex) {
      completionsInLast7Days += 1;
    } else {
      break;
    }
  }

  const weeklyCompletionRatio = Math.min(1, completionsInLast7Days / weeklyGoal);

  return {
    currentStreak,
    completedToday,
    weeklyCompletionRatio,
  };
}

export function calculateHabitStreak(input: StreakCalculationInput): StreakCalculationOutput {
  if (!Number.isInteger(input.weeklyGoal) || input.weeklyGoal <= 0) {
    throw new Error('weeklyGoal must be a positive integer');
  }

  const todayIndex = toUtcDayIndex(input.now);

  if (input.precomputedDayIndicesDesc) {
    return computeFromSortedUniqueDays(
      input.precomputedDayIndicesDesc,
      todayIndex,
      input.weeklyGoal,
    );
  }

  const uniqueSet = new Set<number>();
  for (let i = 0; i < input.completions.length; i += 1) {
    const dayIdx = toUtcDayIndex(input.completions[i].completedAt);
    if (dayIdx <= todayIndex) {
      uniqueSet.add(dayIdx);
    }
  }

  const uniqueDayIndices = Array.from(uniqueSet).sort((a, b) => b - a);
  return computeFromSortedUniqueDays(uniqueDayIndices, todayIndex, input.weeklyGoal);
}
