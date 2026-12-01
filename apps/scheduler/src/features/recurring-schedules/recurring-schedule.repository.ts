import { randomUUID } from 'node:crypto';

import { withTransaction } from '@taskflow/database';

import { getNextRunAt } from '../cron/cron-schedule.js';

interface DueSchedule {
  schedule_id: string;
  job_type: string;
  payload: Record<string, unknown>;
  priority: number;
  max_attempts: number;
  cron_expression: string;
  timezone: string;
  ends_at: Date | null;
  next_run_at: Date;
}

/**
 * Generates one due occurrence atomically.
 *
 * Returns true when an occurrence was generated.
 * Returns false when no eligible occurrence was found.
 */
export async function processDueScheduleOnce(scheduleId?: string): Promise<boolean> {
  return withTransaction(async (client) => {
    const result = await client.query<DueSchedule>(
      `SELECT
         schedule_id,
         job_type,
         payload,
         priority,
         max_attempts,
         cron_expression,
         timezone,
         ends_at,
         next_run_at
       FROM recurring_schedules
       WHERE status = 'active'
       AND ($1::uuid IS NULL OR schedule_id = $1)
         AND next_run_at <= NOW()
         AND (ends_at IS NULL OR next_run_at <= ends_at)
       ORDER BY next_run_at ASC, schedule_id ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1`,
      [scheduleId ?? null]
    );

    const schedule = result.rows[0];

    if (!schedule) {
      // Complete schedules that have no remaining eligible occurrence.
      await client.query(
        `UPDATE recurring_schedules
         SET
           status = 'completed',
           updated_at = NOW()
         WHERE status = 'active'
         AND ($1::uuid IS NULL OR schedule_id = $1)
           AND ends_at IS NOT NULL
           AND next_run_at > ends_at`,
        [scheduleId ?? null]
      );

      return false;
    }

    const jobId = randomUUID();
    const eventId = randomUUID();

    const scheduledFor = new Date(schedule.next_run_at);

    // Calculate from the previous scheduled occurrence, not the current
    // time. This preserves missed occurrences after a Scheduler outage.
    const nextRunAt = getNextRunAt(schedule.cron_expression, schedule.timezone, scheduledFor);

    await client.query(
      `INSERT INTO jobs (
         job_id,
         job_type,
         payload,
         priority,
         max_attempts,
         run_at,
         requested_run_at,
         status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $6, 'pending')`,
      [
        jobId,
        schedule.job_type,
        JSON.stringify(schedule.payload),
        schedule.priority,
        schedule.max_attempts,
        scheduledFor,
      ]
    );

    await client.query(
      `INSERT INTO outbox_events (
         outbox_id,
         aggregate_type,
         aggregate_id,
         event_type,
         payload,
         available_at
       )
       VALUES ($1, 'job', $2, 'job.created', $3, $4)`,
      [
        eventId,
        jobId,
        JSON.stringify({
          eventId,
          jobId,
          jobType: schedule.job_type,
        }),
        scheduledFor,
      ]
    );

    await client.query(
      `INSERT INTO recurring_schedule_runs (
         schedule_id,
         scheduled_for,
         job_id
       )
       VALUES ($1, $2, $3)`,
      [schedule.schedule_id, scheduledFor, jobId]
    );

    await client.query(
      `UPDATE recurring_schedules
       SET
         last_run_at = $2,
         next_run_at = $3,
         status = CASE
           WHEN ends_at IS NOT NULL AND $3 > ends_at
             THEN 'completed'
           ELSE 'active'
         END,
         updated_at = NOW()
       WHERE schedule_id = $1`,
      [schedule.schedule_id, scheduledFor, nextRunAt]
    );

    return true;
  });
}
