import { randomUUID } from 'node:crypto';

import { withTransaction, pool } from '@taskflow/database';
import { CronExpressionParser } from 'cron-parser';

import type {
  CreateRecurringScheduleInput,
  ListRecurringSchedulesQuery,
  ListRecurringScheduleRunsQuery,
} from './recurring-schedules.schema.js';
import type {
  RecurringScheduleResponse,
  RecurringScheduleRunResponse,
  ListRecurringSchedulesResponse,
  ListRecurringScheduleRunsResponse,
} from './recurring-schedules.types.js';

interface RecurringScheduleRow {
  schedule_id: string;
  schedule_name: string;
  job_type: string;
  payload: Record<string, unknown>;
  priority: number;
  max_attempts: number;
  cron_expression: string;
  timezone: string;
  starts_at: Date;
  ends_at: Date | null;
  next_run_at: Date;
  last_run_at: Date | null;
  status: 'active' | 'paused' | 'completed' | 'cancelled';
  created_at: Date;
  updated_at: Date;
}
interface RecurringScheduleRunRow {
  run_id: string;
  schedule_id: string;
  scheduled_for: Date;
  job_id: string;
  created_at: Date;
}

function mapSchedule(row: RecurringScheduleRow): RecurringScheduleResponse {
  return {
    scheduleId: row.schedule_id,
    scheduleName: row.schedule_name,
    jobType: row.job_type,
    payload: row.payload,
    priority: row.priority,
    maxAttempts: row.max_attempts,
    cronExpression: row.cron_expression,
    timezone: row.timezone,
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at?.toISOString() ?? null,
    nextRunAt: row.next_run_at.toISOString(),
    lastRunAt: row.last_run_at?.toISOString() ?? null,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function createRecurringSchedule(
  input: CreateRecurringScheduleInput
): Promise<RecurringScheduleResponse> {
  const scheduleId = randomUUID();

  const startsAt = input.startsAt ? new Date(input.startsAt) : new Date();

  const endsAt = input.endsAt ? new Date(input.endsAt) : null;

  // Subtract 1 ms so an occurrence exactly at startsAt is included.
  const referenceDate = new Date(startsAt.getTime() - 1);

  const nextRunAt = CronExpressionParser.parse(input.cronExpression, {
    currentDate: referenceDate,
    tz: input.timezone,
  })
    .next()
    .toDate();

  if (endsAt && nextRunAt > endsAt) {
    throw new Error('The schedule has no cron occurrence within its start and end dates');
  }

  return withTransaction(async (client) => {
    const result = await client.query<RecurringScheduleRow>(
      `INSERT INTO recurring_schedules (
         schedule_id,
         schedule_name,
         job_type,
         payload,
         priority,
         max_attempts,
         cron_expression,
         timezone,
         starts_at,
         ends_at,
         next_run_at,
         status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'active')
       RETURNING *`,
      [
        scheduleId,
        input.scheduleName,
        input.jobType,
        JSON.stringify(input.payload),
        input.priority,
        input.maxAttempts,
        input.cronExpression,
        input.timezone,
        startsAt,
        endsAt,
        nextRunAt,
      ]
    );

    const insertedSchedule = result.rows[0];

    if (!insertedSchedule) {
      throw new Error('Failed to create recurring schedule');
    }

    return mapSchedule(insertedSchedule);
  });
}

export async function getRecurringScheduleById(
  scheduleId: string
): Promise<RecurringScheduleResponse | null> {
  const result = await pool.query<RecurringScheduleRow>(
    `SELECT *
     FROM recurring_schedules
     WHERE schedule_id = $1`,
    [scheduleId]
  );

  const schedule = result.rows[0];

  if (!schedule) {
    return null;
  }

  return mapSchedule(schedule);
}

export async function listRecurringSchedules(
  query: ListRecurringSchedulesQuery
): Promise<ListRecurringSchedulesResponse> {
  const { page, limit, status } = query;
  const offset = (page - 1) * limit;

  const countResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*) AS count
     FROM recurring_schedules
     WHERE ($1::varchar IS NULL OR status = $1)`,
    [status ?? null]
  );

  const totalItems = Number(countResult.rows[0]?.count ?? 0);

  const result = await pool.query<RecurringScheduleRow>(
    `SELECT *
     FROM recurring_schedules
     WHERE ($1::varchar IS NULL OR status = $1)
     ORDER BY created_at DESC, schedule_id DESC
     LIMIT $2 OFFSET $3`,
    [status ?? null, limit, offset]
  );

  const totalPages = Math.ceil(totalItems / limit);

  return {
    schedules: result.rows.map(mapSchedule),
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1 && totalPages > 0,
    },
  };
}

export async function pauseRecurringSchedule(
  scheduleId: string
): Promise<RecurringScheduleResponse | null> {
  return withTransaction(async (client) => {
    const result = await client.query<RecurringScheduleRow>(
      `SELECT *
       FROM recurring_schedules
       WHERE schedule_id = $1
       FOR UPDATE`,
      [scheduleId]
    );

    const schedule = result.rows[0];

    if (!schedule) {
      return null;
    }

    if (schedule.status === 'paused') {
      return mapSchedule(schedule);
    }

    if (schedule.status !== 'active') {
      throw new Error(`Cannot pause a schedule with status '${schedule.status}'`);
    }

    const updated = await client.query<RecurringScheduleRow>(
      `UPDATE recurring_schedules
       SET status = 'paused', updated_at = NOW()
       WHERE schedule_id = $1
       RETURNING *`,
      [scheduleId]
    );

    const updatedSchedule = updated.rows[0];

    if (!updatedSchedule) {
      throw new Error('Failed to pause recurring schedule');
    }

    return mapSchedule(updatedSchedule);
  });
}

export async function resumeRecurringSchedule(
  scheduleId: string
): Promise<RecurringScheduleResponse | null> {
  return withTransaction(async (client) => {
    const result = await client.query<RecurringScheduleRow>(
      `SELECT *
       FROM recurring_schedules
       WHERE schedule_id = $1
       FOR UPDATE`,
      [scheduleId]
    );

    const schedule = result.rows[0];

    if (!schedule) {
      return null;
    }

    if (schedule.status === 'active') {
      return mapSchedule(schedule);
    }

    if (schedule.status !== 'paused') {
      throw new Error(`Cannot resume a schedule with status '${schedule.status}'`);
    }

    const updated = await client.query<RecurringScheduleRow>(
      `UPDATE recurring_schedules
       SET status = 'active', updated_at = NOW()
       WHERE schedule_id = $1
       RETURNING *`,
      [scheduleId]
    );

    const updatedSchedule = updated.rows[0];

    if (!updatedSchedule) {
      throw new Error('Failed to resume recurring schedule');
    }

    return mapSchedule(updatedSchedule);
  });
}

export async function cancelRecurringSchedule(
  scheduleId: string
): Promise<RecurringScheduleResponse | null> {
  return withTransaction(async (client) => {
    const result = await client.query<RecurringScheduleRow>(
      `SELECT *
       FROM recurring_schedules
       WHERE schedule_id = $1
       FOR UPDATE`,
      [scheduleId]
    );

    const schedule = result.rows[0];

    if (!schedule) {
      return null;
    }

    if (schedule.status === 'cancelled') {
      return mapSchedule(schedule);
    }

    if (schedule.status === 'completed') {
      throw new Error('Cannot cancel a completed schedule');
    }

    const updated = await client.query<RecurringScheduleRow>(
      `UPDATE recurring_schedules
       SET status = 'cancelled', updated_at = NOW()
       WHERE schedule_id = $1
       RETURNING *`,
      [scheduleId]
    );

    const updatedSchedule = updated.rows[0];

    if (!updatedSchedule) {
      throw new Error('Failed to cancel recurring schedule');
    }

    return mapSchedule(updatedSchedule);
  });
}

export async function listRecurringScheduleRuns(
  scheduleId: string,
  query: ListRecurringScheduleRunsQuery
): Promise<ListRecurringScheduleRunsResponse | null> {
  const { page, limit } = query;
  const offset = (page - 1) * limit;

  // Confirm the parent schedule exists.
  const scheduleResult = await pool.query(
    `SELECT schedule_id
     FROM recurring_schedules
     WHERE schedule_id = $1`,
    [scheduleId]
  );

  if (scheduleResult.rowCount === 0) {
    return null;
  }

  const countResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*) AS count
     FROM recurring_schedule_runs
     WHERE schedule_id = $1`,
    [scheduleId]
  );

  const totalItems = Number(countResult.rows[0]?.count ?? 0);

  const result = await pool.query<RecurringScheduleRunRow>(
    `SELECT run_id, schedule_id, scheduled_for, job_id, created_at
     FROM recurring_schedule_runs
     WHERE schedule_id = $1
     ORDER BY scheduled_for DESC, run_id DESC
     LIMIT $2 OFFSET $3`,
    [scheduleId, limit, offset]
  );

  const runs: RecurringScheduleRunResponse[] = result.rows.map((row) => ({
    runId: row.run_id,
    scheduleId: row.schedule_id,
    scheduledFor: row.scheduled_for.toISOString(),
    jobId: row.job_id,
    createdAt: row.created_at.toISOString(),
  }));

  const totalPages = Math.ceil(totalItems / limit);

  return {
    runs,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1 && totalPages > 0,
    },
  };
}
