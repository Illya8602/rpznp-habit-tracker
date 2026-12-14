import { Habit, HabitLog, IHabitRepository } from './habit.repository.js';
import { NotFoundError } from './errors.js';
import {
  createHabitAnalyticsService,
  HabitAnalyticsService,
} from '../../packages/habit-analytics/src/index.js';
import { logger } from '../shared/logger.js';

export class HabitService {
  private readonly analyticsService: HabitAnalyticsService;

  constructor(private readonly habitRepo: IHabitRepository) {
    this.analyticsService = createHabitAnalyticsService({
      dataSource: habitRepo,
      logger,
    });
  }

  async createHabit(userId: string, title: string, frequency: string): Promise<Habit> {
    logger.info({ userId, frequency }, 'Creating habit');
    return this.habitRepo.createHabit({ userId, title, frequency });
  }

  async getHabitsByUser(userId: string): Promise<Habit[]> {
    logger.info({ userId }, 'Fetching user habits');
    return this.habitRepo.getHabitsByUser(userId);
  }

  async logCompletion(habitId: string, notes?: string): Promise<HabitLog> {
    logger.info({ habitId }, 'Logging habit completion');
    const habit = await this.habitRepo.findHabitById(habitId);
    if (!habit) throw new NotFoundError('Habit');

    return this.habitRepo.addLog({ habitId, completedAt: new Date(), notes });
  }

  async getAnalytics(habitId: string, now?: Date) {
    const result = await this.analyticsService.getAnalytics(habitId, now);
    if (!result) throw new NotFoundError('Habit');
    return result;
  }
}
