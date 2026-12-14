import Fastify, { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import { requestContextStorage } from './shared/context.js';
import { logger } from './shared/logger.js';
import { getAppInfo } from './shared/app-info.js';
import { DomainError } from './domain/errors.js';
import { IHabitRepository } from './domain/habit.repository.js';
import { HabitService } from './domain/habit.service.js';
import { HabitController } from './http/habit.controller.js';

const uuidSchema = { type: 'string', format: 'uuid' } as const;

const createHabitSchema = {
  body: {
    type: 'object',
    required: ['userId', 'title', 'frequency'],
    additionalProperties: false,
    properties: {
      userId: uuidSchema,
      title: { type: 'string', minLength: 1, maxLength: 255 },
      frequency: { type: 'string', enum: ['daily', 'weekly'] },
    },
  },
} as const;

const getHabitsSchema = {
  querystring: {
    type: 'object',
    required: ['userId'],
    properties: {
      userId: uuidSchema,
    },
  },
} as const;

const habitIdParamsSchema = {
  type: 'object',
  required: ['id'],
  properties: {
    id: uuidSchema,
  },
} as const;

const logCompletionSchema = {
  params: habitIdParamsSchema,
  body: {
    type: ['object', 'null'],
    additionalProperties: false,
    properties: {
      notes: { type: 'string', maxLength: 1000 },
    },
  },
} as const;

const getAnalyticsSchema = {
  params: habitIdParamsSchema,
} as const;

export function buildApp(habitRepo: IHabitRepository): FastifyInstance {
  const fastify = Fastify({ disableRequestLogging: true });

  fastify.addHook(
    'onRequest',
    (req: FastifyRequest, _reply: FastifyReply, done: (err?: Error) => void) => {
      const processId = (req.headers['x-process-id'] as string) || randomUUID();
      requestContextStorage.run({ processId }, () => {
        done();
      });
    },
  );

  fastify.setErrorHandler(
    (
      error: Error & { validation?: unknown; statusCode?: number },
      _req: FastifyRequest,
      reply: FastifyReply,
    ) => {
      if (error.validation) {
        logger.warn({ err: error }, 'Request validation failed');
        return reply.status(400).send({
          error: 'ValidationError',
          message: error.message,
        });
      }

      if (error instanceof DomainError) {
        logger.warn({ err: error }, error.message);
        return reply.status(error.statusCode).send({
          error: error.name,
          message: error.message,
        });
      }

      logger.error({ err: error }, 'Unhandled application error');
      return reply.status(500).send({
        error: 'InternalServerError',
        message: 'An unexpected error occurred',
      });
    },
  );

  fastify.get('/health', async (_req: FastifyRequest, reply: FastifyReply) => {
    const dbReady = await habitRepo.ping();
    if (!dbReady) {
      return reply.status(503).send({ status: 'degraded', db: 'unreachable' });
    }
    return reply.status(200).send({ status: 'ok', db: 'ok' });
  });

  fastify.get('/version', async (_req: FastifyRequest, reply: FastifyReply) => {
    return reply.status(200).send(getAppInfo());
  });

  const habitService = new HabitService(habitRepo);
  const habitController = new HabitController(habitService);

  fastify.post<{ Body: { userId: string; title: string; frequency: string } }>(
    '/habits',
    { schema: createHabitSchema },
    habitController.createHabit,
  );
  fastify.get<{ Querystring: { userId: string } }>(
    '/habits',
    { schema: getHabitsSchema },
    habitController.getHabits,
  );
  fastify.post<{ Params: { id: string }; Body: { notes?: string } }>(
    '/habits/:id/logs',
    { schema: logCompletionSchema },
    habitController.logCompletion,
  );
  fastify.get<{ Params: { id: string } }>(
    '/habits/:id/analytics',
    { schema: getAnalyticsSchema },
    habitController.getAnalytics,
  );

  return fastify;
}
