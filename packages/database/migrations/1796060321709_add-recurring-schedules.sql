
-- Up Migration

-- 1. Recurring schedules: durable definitions for repeated jobs
CREATE TABLE recurring_schedules (
    schedule_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    schedule_name VARCHAR(150) NOT NULL,
    job_type VARCHAR(150) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,

    priority INTEGER NOT NULL DEFAULT 0
        CHECK (priority BETWEEN 0 AND 10),

    max_attempts INTEGER NOT NULL DEFAULT 3
        CHECK (max_attempts BETWEEN 1 AND 100),

    cron_expression VARCHAR(100) NOT NULL,
    timezone VARCHAR(100) NOT NULL,

    starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ends_at TIMESTAMPTZ,

    next_run_at TIMESTAMPTZ NOT NULL,
    last_run_at TIMESTAMPTZ,

    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'paused', 'completed', 'cancelled')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT recurring_schedules_end_after_start
        CHECK (ends_at IS NULL OR ends_at > starts_at),

    CONSTRAINT recurring_schedules_next_run_after_start
        CHECK (next_run_at >= starts_at)
);

-- 2. Recurring schedule runs: one record per generated occurrence
CREATE TABLE recurring_schedule_runs (
    run_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    schedule_id UUID NOT NULL
        REFERENCES recurring_schedules(schedule_id) ON DELETE CASCADE,

    scheduled_for TIMESTAMPTZ NOT NULL,

    job_id UUID NOT NULL UNIQUE
        REFERENCES jobs(job_id) ON DELETE RESTRICT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_recurring_schedule_occurrence
        UNIQUE (schedule_id, scheduled_for)
);

-- Index for scheduler workers claiming due schedules
CREATE INDEX idx_recurring_schedules_due
    ON recurring_schedules (next_run_at, schedule_id)
    WHERE status = 'active';

-- Index for schedule execution history
CREATE INDEX idx_recurring_schedule_runs_history
    ON recurring_schedule_runs (schedule_id, scheduled_for DESC);


-- Down Migration

DROP TABLE IF EXISTS recurring_schedule_runs;
DROP TABLE IF EXISTS recurring_schedules;
