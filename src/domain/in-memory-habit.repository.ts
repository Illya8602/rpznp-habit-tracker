import { randomUUID } from 'node:crypto';
import { Habit, HabitLog, IHabitRepository } from './habit.repository.js';

export class InMemoryHabitRepository implements IHabitRepository {
  private habits: Map<string, Habit> = new Map();
  private logs: HabitLog[] = [];

  async init(): Promise<void> {}

  async ping(): Promise<boolean> {
    return true;
  }

  async createHabit(data: Omit<Habit, 'id' | 'createdAt'>): Promise<Habit> {
    const habit: Habit = {
      id: randomUUID(),
      createdAt: new Date(),
      ...data,
    };
    this.habits.set(habit.id, habit);
    return habit;
  }

  async findHabitById(id: string): Promise<Habit | null> {
    return this.habits.get(id) || null;
  }

  async getHabitsByUser(userId: string): Promise<Habit[]> {
    return Array.from(this.habits.values()).filter((h) => h.userId === userId);
  }

  async addLog(data: Omit<HabitLog, 'id'>): Promise<HabitLog> {
    const log: HabitLog = {
      id: randomUUID(),
      ...data,
    };
    this.logs.push(log);
    return log;
  }

  async findLogToday(habitId: string): Promise<HabitLog | null> {
    const today = new Date().toISOString().split('T')[0];
    return (
      this.logs.find(
        (l) => l.habitId === habitId && l.completedAt.toISOString().split('T')[0] === today,
      ) || null
    );
  }

  async getLogsForHabit(habitId: string): Promise<HabitLog[]> {
    return this.logs.filter((l) => l.habitId === habitId);
  }

  async close(): Promise<void> {}
}
