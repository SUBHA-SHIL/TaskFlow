import type { FastifyPluginAsync } from 'fastify';

import {
  createRecurringScheduleSchema,
  listRecurringSchedulesQuerySchema,
  recurringScheduleIdSchema,
  listRecurringScheduleRunsQuerySchema,
} from './recurring-schedules.schema.js';

import {
  createRecurringSchedule,
  getRecurringScheduleById,
  listRecurringSchedules,
  pauseRecurringSchedule,
  resumeRecurringSchedule,
  cancelRecurringSchedule,
  listRecurringScheduleRuns,
} from './recurring-schedules.service.js';

export const recurringSchedulesRoutes: FastifyPluginAsync = async (app) => {
  // Create a recurring schedule
  app.post('/recurring-schedules', async (request, reply) => {
    const validation = createRecurringScheduleSchema.safeParse(request.body);

    if (!validation.success) {
      return reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid recurring schedule request',
          details: validation.error.issues,
        },
      });
    }

    try {
      const schedule = await createRecurringSchedule(validation.data);

      return reply.code(201).send({
        message: 'Recurring schedule created successfully',
        data: schedule,
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('no cron occurrence')) {
        return reply.code(400).send({
          error: {
            code: 'INVALID_SCHEDULE_RANGE',
            message: error.message,
          },
        });
      }

      throw error;
    }
  });

  // List recurring schedules
  app.get('/recurring-schedules', async (request, reply) => {
    const validation = listRecurringSchedulesQuerySchema.safeParse(request.query);

    if (!validation.success) {
      return reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid recurring schedule listing parameters',
          details: validation.error.issues,
        },
      });
    }

    const result = await listRecurringSchedules(validation.data);

    return reply.code(200).send({
      data: result.schedules,
      pagination: result.pagination,
    });
  });

  // Retrieve a recurring schedule
  app.get<{ Params: { scheduleId: string } }>(
    '/recurring-schedules/:scheduleId',
    async (request, reply) => {
      const validation = recurringScheduleIdSchema.safeParse(request.params.scheduleId);

      if (!validation.success) {
        return reply.code(400).send({
          error: {
            code: 'INVALID_SCHEDULE_ID',
            message: 'The provided schedule ID must be a valid UUID',
          },
        });
      }

      const schedule = await getRecurringScheduleById(validation.data);

      if (!schedule) {
        return reply.code(404).send({
          error: {
            code: 'SCHEDULE_NOT_FOUND',
            message: 'Recurring schedule not found',
          },
        });
      }

      return reply.code(200).send({
        data: schedule,
      });
    }
  );

  // Pause a recurring schedule
  app.post<{ Params: { scheduleId: string } }>(
    '/recurring-schedules/:scheduleId/pause',
    async (request, reply) => {
      const validation = recurringScheduleIdSchema.safeParse(request.params.scheduleId);

      if (!validation.success) {
        return reply.code(400).send({
          error: {
            code: 'INVALID_SCHEDULE_ID',
            message: 'Invalid schedule ID format',
          },
        });
      }

      try {
        const schedule = await pauseRecurringSchedule(validation.data);

        if (!schedule) {
          return reply.code(404).send({
            error: {
              code: 'SCHEDULE_NOT_FOUND',
              message: 'Recurring schedule not found',
            },
          });
        }

        return reply.code(200).send({ data: schedule });
      } catch (error) {
        if (error instanceof Error && error.message.includes('Cannot pause')) {
          return reply.code(409).send({
            error: {
              code: 'SCHEDULE_NOT_PAUSABLE',
              message: error.message,
            },
          });
        }

        throw error;
      }
    }
  );

  // Resume a recurring schedule
  app.post<{ Params: { scheduleId: string } }>(
    '/recurring-schedules/:scheduleId/resume',
    async (request, reply) => {
      const validation = recurringScheduleIdSchema.safeParse(request.params.scheduleId);

      if (!validation.success) {
        return reply.code(400).send({
          error: {
            code: 'INVALID_SCHEDULE_ID',
            message: 'Invalid schedule ID format',
          },
        });
      }

      try {
        const schedule = await resumeRecurringSchedule(validation.data);

        if (!schedule) {
          return reply.code(404).send({
            error: {
              code: 'SCHEDULE_NOT_FOUND',
              message: 'Recurring schedule not found',
            },
          });
        }

        return reply.code(200).send({ data: schedule });
      } catch (error) {
        if (error instanceof Error && error.message.includes('Cannot resume')) {
          return reply.code(409).send({
            error: {
              code: 'SCHEDULE_NOT_RESUMABLE',
              message: error.message,
            },
          });
        }

        throw error;
      }
    }
  );

  // Cancel a recurring schedule
  app.delete<{ Params: { scheduleId: string } }>(
    '/recurring-schedules/:scheduleId',
    async (request, reply) => {
      const validation = recurringScheduleIdSchema.safeParse(request.params.scheduleId);

      if (!validation.success) {
        return reply.code(400).send({
          error: {
            code: 'INVALID_SCHEDULE_ID',
            message: 'Invalid schedule ID format',
          },
        });
      }

      try {
        const schedule = await cancelRecurringSchedule(validation.data);

        if (!schedule) {
          return reply.code(404).send({
            error: {
              code: 'SCHEDULE_NOT_FOUND',
              message: 'Recurring schedule not found',
            },
          });
        }

        return reply.code(200).send({ data: schedule });
      } catch (error) {
        if (error instanceof Error && error.message.includes('Cannot cancel')) {
          return reply.code(409).send({
            error: {
              code: 'SCHEDULE_NOT_CANCELLABLE',
              message: error.message,
            },
          });
        }

        throw error;
      }
    }
  );

  // List execution history for a recurring schedule
  app.get<{ Params: { scheduleId: string } }>(
    '/recurring-schedules/:scheduleId/runs',
    async (request, reply) => {
      const idValidation = recurringScheduleIdSchema.safeParse(request.params.scheduleId);

      if (!idValidation.success) {
        return reply.code(400).send({
          error: {
            code: 'INVALID_SCHEDULE_ID',
            message: 'Invalid schedule ID format',
          },
        });
      }

      const queryValidation = listRecurringScheduleRunsQuerySchema.safeParse(request.query);

      if (!queryValidation.success) {
        return reply.code(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid execution history parameters',
            details: queryValidation.error.issues,
          },
        });
      }

      const result = await listRecurringScheduleRuns(idValidation.data, queryValidation.data);

      if (!result) {
        return reply.code(404).send({
          error: {
            code: 'SCHEDULE_NOT_FOUND',
            message: 'Recurring schedule not found',
          },
        });
      }

      return reply.code(200).send({
        data: result.runs,
        pagination: result.pagination,
      });
    }
  );
};
