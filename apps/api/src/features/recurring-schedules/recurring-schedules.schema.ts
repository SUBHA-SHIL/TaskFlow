import { CronExpressionParser } from 'cron-parser';
import { z } from 'zod';

export const createRecurringScheduleSchema = z
  .object({
    scheduleName: z.string().trim().min(1).max(150),

    jobType: z.string().trim().min(1).max(150),

    payload: z.record(z.string(), z.unknown()).default({}),

    priority: z.number().int().min(0).max(10).default(0),

    maxAttempts: z.number().int().min(1).max(100).default(3),

    cronExpression: z.string().trim().min(1).max(100),

    timezone: z.string().trim().min(1).max(100),

    startsAt: z.iso.datetime({ offset: true }).optional(),

    endsAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    // TaskFlow supports standard five-field cron expressions.
    if (data.cronExpression.split(/\s+/).length !== 5) {
      ctx.addIssue({
        code: 'custom',
        path: ['cronExpression'],
        message: 'Cron expression must contain exactly five fields',
      });
    } else {
      try {
        CronExpressionParser.parse(data.cronExpression, {
          tz: data.timezone,
        });
      } catch {
        ctx.addIssue({
          code: 'custom',
          path: ['cronExpression'],
          message: 'Invalid cron expression',
        });
      }
    }

    // Validate the supplied IANA timezone.
    try {
      new Intl.DateTimeFormat('en-US', {
        timeZone: data.timezone,
      });
    } catch {
      ctx.addIssue({
        code: 'custom',
        path: ['timezone'],
        message: 'Invalid IANA timezone',
      });
    }

    // Validate the schedule's date range when both dates are supplied.
    if (
      data.startsAt &&
      data.endsAt &&
      new Date(data.endsAt).getTime() <= new Date(data.startsAt).getTime()
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'End time must be later than start time',
      });
    }
  });

export const listRecurringSchedulesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(10),

  status: z.enum(['active', 'paused', 'completed', 'cancelled']).optional(),
});

export const recurringScheduleIdSchema = z.uuid();

export type CreateRecurringScheduleInput = z.infer<typeof createRecurringScheduleSchema>;

export type ListRecurringSchedulesQuery = z.infer<typeof listRecurringSchedulesQuerySchema>;

export const listRecurringScheduleRunsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export type ListRecurringScheduleRunsQuery = z.infer<typeof listRecurringScheduleRunsQuerySchema>;
