import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { pool } from '@taskflow/database';

import { processDueScheduleOnce } from '../src/features/recurring-schedules/recurring-schedule.repository.js';

const scheduleId = randomUUID();
const jobType = 'recurring_schedule_integration_test';

let inserted = false;

async function main(): Promise<void> {
    try {
        // Create a schedule whose first occurrence is already due.
        const scheduledFor = new Date(
            Math.floor(Date.now() / 60_000) * 60_000,
        );

        await pool.query(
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
         next_run_at,
         status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, 'active')`,
            [
                scheduleId,
                'Recurring schedule integration test',
                jobType,
                JSON.stringify({ test: true }),
                7,
                3,
                '* * * * *',
                'Asia/Kolkata',
                scheduledFor,
            ]
        );

        inserted = true;

        console.log('Created temporary recurring schedule.');

        // Process its first occurrence.
        const processed = await processDueScheduleOnce(scheduleId);

        assert.equal(processed, true, 'Expected the due schedule to be processed.');

        console.log('PASS: Due occurrence was processed.');

        // Verify the generated job.
        const jobResult = await pool.query<{
            job_id: string;
            job_type: string;
            payload: { test: boolean };
            priority: number;
            max_attempts: number;
            status: string;
            run_at: Date;
            requested_run_at: Date;
        }>(
            `SELECT
         j.job_id,
         j.job_type,
         j.payload,
         j.priority,
         j.max_attempts,
         j.status,
         j.run_at,
         j.requested_run_at
       FROM recurring_schedule_runs r
       JOIN jobs j ON j.job_id = r.job_id
       WHERE r.schedule_id = $1`,
            [scheduleId]
        );

        assert.equal(jobResult.rowCount, 1, 'Expected exactly one generated job.');

        const job = jobResult.rows[0]!;

        assert.equal(job.job_type, jobType);
        assert.deepEqual(job.payload, { test: true });
        assert.equal(job.priority, 7);
        assert.equal(job.max_attempts, 3);
        assert.equal(job.status, 'pending');
        assert.equal(new Date(job.run_at).getTime(), scheduledFor.getTime());
        assert.equal(new Date(job.requested_run_at).getTime(), scheduledFor.getTime());

        console.log('PASS: Generated job has the expected values.');

        // Verify the outbox event.
        const outboxResult = await pool.query<{
            event_type: string;
            aggregate_id: string;
            available_at: Date;
            payload: { jobId: string; jobType: string; eventId: string };
        }>(
            `SELECT
         event_type,
         aggregate_id,
         available_at,
         payload
       FROM outbox_events
       WHERE aggregate_id = $1`,
            [job.job_id]
        );

        assert.equal(outboxResult.rowCount, 1, 'Expected exactly one outbox event.');

        const event = outboxResult.rows[0]!;

        assert.equal(event.event_type, 'job.created');
        assert.equal(event.aggregate_id, job.job_id);
        assert.equal(event.payload.jobId, job.job_id);
        assert.equal(event.payload.jobType, jobType);
        assert.ok(event.payload.eventId);

        assert.equal(new Date(event.available_at).getTime(), scheduledFor.getTime());

        console.log('PASS: Exactly one matching outbox event was created.');

        // Verify recurring run history.
        const runResult = await pool.query<{
            scheduled_for: Date;
            job_id: string;
        }>(
            `SELECT scheduled_for, job_id
       FROM recurring_schedule_runs
       WHERE schedule_id = $1`,
            [scheduleId]
        );

        assert.equal(runResult.rowCount, 1);
        assert.equal(runResult.rows[0]!.job_id, job.job_id);

        assert.equal(new Date(runResult.rows[0]!.scheduled_for).getTime(), scheduledFor.getTime());

        console.log('PASS: Recurring occurrence history was recorded.');

        // Verify schedule advancement.
        const scheduleResult = await pool.query<{
            last_run_at: Date;
            next_run_at: Date;
            status: string;
        }>(
            `SELECT last_run_at, next_run_at, status
       FROM recurring_schedules
       WHERE schedule_id = $1`,
            [scheduleId]
        );

        const updatedSchedule = scheduleResult.rows[0]!;

        assert.equal(new Date(updatedSchedule.last_run_at).getTime(), scheduledFor.getTime());

        assert.ok(
            new Date(updatedSchedule.next_run_at).getTime() > scheduledFor.getTime(),
            'Expected next_run_at to advance.'
        );

        assert.equal(updatedSchedule.status, 'active');

        console.log('PASS: Schedule advanced to its next occurrence.');

        // A second immediate call must not generate the same occurrence.
        const secondProcessed = await processDueScheduleOnce(scheduleId);

        assert.equal(secondProcessed, false, 'Expected the same occurrence not to be generated twice.');

        const finalRunCount = await pool.query<{ count: number }>(
            `SELECT COUNT(*)::int AS count
       FROM recurring_schedule_runs
       WHERE schedule_id = $1`,
            [scheduleId]
        );

        assert.equal(finalRunCount.rows[0]!.count, 1);

        console.log('PASS: Duplicate occurrence was not generated.');

        console.log('Recurring schedule integration test PASSED.');
    } finally {
        try {
            if (inserted) {
                // Capture generated job IDs before the schedule deletion
                // cascades to recurring_schedule_runs.
                const generatedJobs = await pool.query<{ job_id: string }>(
                    `SELECT job_id
           FROM recurring_schedule_runs
           WHERE schedule_id = $1`,
                    [scheduleId]
                );

                const jobIds = generatedJobs.rows.map((row) => row.job_id);

                if (jobIds.length > 0) {
                    await pool.query(
                        `DELETE FROM outbox_events
             WHERE aggregate_id = ANY($1::uuid[])`,
                        [jobIds]
                    );
                }

                // Cascades to recurring_schedule_runs.
                await pool.query(
                    `DELETE FROM recurring_schedules
           WHERE schedule_id = $1`,
                    [scheduleId]
                );

                if (jobIds.length > 0) {
                    await pool.query(
                        `DELETE FROM jobs
             WHERE job_id = ANY($1::uuid[])`,
                        [jobIds]
                    );
                }

                console.log('Temporary test records cleaned up.');
            }
        } finally {
            await pool.end();
        }
    }
}

main().catch((error: unknown) => {
    console.error('Recurring schedule integration test FAILED:', error);
    process.exitCode = 1;
});
