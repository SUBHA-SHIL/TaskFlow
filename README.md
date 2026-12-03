# TaskFlow

### Distributed, Fault-Tolerant Background Job Processing System

TaskFlow is a distributed background job processing system built with **Node.js, TypeScript, Fastify, PostgreSQL, and RabbitMQ**.

It provides an asynchronous job-processing architecture in which clients submit jobs through a REST API, PostgreSQL stores their authoritative state, a dispatcher publishes work through RabbitMQ, and independent worker processes execute jobs concurrently.

TaskFlow is designed to handle unreliable infrastructure and distributed execution challenges through transactional outbox publishing, idempotency, priority-based dispatch, delayed execution, recurring schedules, retries, worker heartbeats, execution leases, and crash recovery.

---

## Table of Contents

- [Features](#features)
- [Technology Stack](#technology-stack)
- [Architecture](#architecture)
- [Job Processing Workflow](#job-processing-workflow)
- [Job Lifecycle and Statuses](#job-lifecycle-and-statuses)
- [Scheduling](#scheduling)
- [Reliability and Fault Tolerance](#reliability-and-fault-tolerance)
- [RabbitMQ Topology](#rabbitmq-topology)
- [REST API Reference](#rest-api-reference)
- [Database Design](#database-design)
- [Entity Relationship Diagram](#entity-relationship-diagram)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Configuration](#environment-configuration)
- [Running the Applications](#running-the-applications)
- [Database Migrations](#database-migrations)
- [Testing](#testing)
- [Important Design Decisions](#important-design-decisions)
- [Limitations and Future Improvements](#limitations-and-future-improvements)

---

## Features

### Job Management

- Create and persist background jobs.
- Retrieve individual jobs by UUID.
- List jobs with pagination and status filtering.
- Cancel pending and scheduled jobs.
- Request cancellation of currently running jobs.
- Manually retry eligible failed or dead jobs.
- Store job payloads and execution results as JSONB.
- Track job status, attempt counts, errors, and timestamps.

### Distributed Execution

- Independent API, dispatcher, scheduler, and worker applications.
- RabbitMQ-based asynchronous message delivery.
- Multiple worker processes.
- Configurable worker concurrency.
- Job-type-specific handler registration.
- Database-backed atomic job claiming.
- Independent scaling of processing workers.

### Scheduling and Priorities

- Immediate job execution.
- Delayed job execution.
- Future execution using scheduling timestamps.
- Priority-based job dispatching.
- Priority values from 0 to 10.
- Cron-based recurring schedules.
- IANA timezone support.
- Schedule start and end dates.
- Pause, resume, and cancel recurring schedules.
- Execution history for individual recurring occurrences.
- Catch-up of missed recurring occurrences after scheduler downtime.

### Reliability

- PostgreSQL transactional outbox.
- RabbitMQ publisher confirms.
- At-least-once message delivery.
- Idempotency keys for job creation.
- Duplicate execution prevention through database-backed claiming.
- Job-level retries with exponential backoff.
- Infrastructure-level message retries.
- Dead-letter handling.
- Worker heartbeats.
- Lease-based job ownership.
- Stale-worker detection.
- Abandoned execution recovery.
- Graceful worker and scheduler shutdown.
- Transaction rollback and commit failure handling.

---

## Technology Stack

| Technology        | Responsibility                       |
| ----------------- | ------------------------------------ |
| Node.js           | Application runtime                  |
| TypeScript        | Type-safe application development    |
| Fastify           | REST API framework                   |
| PostgreSQL        | Durable database and source of truth |
| RabbitMQ 4        | Asynchronous message broker          |
| Docker            | Local infrastructure                 |
| Docker Compose    | Infrastructure orchestration         |
| npm Workspaces    | Monorepo management                  |
| `pg`              | PostgreSQL client                    |
| `node-pg-migrate` | Database migrations                  |
| `amqplib`         | RabbitMQ communication               |
| `cron-parser`     | Cron expression parsing              |
| Zod               | Request validation                   |
| Prettier          | Code formatting                      |
| ESLint            | Static code analysis                 |

### Why PostgreSQL and RabbitMQ?

TaskFlow uses PostgreSQL and RabbitMQ for separate responsibilities.

**PostgreSQL** stores durable job records, execution attempts, worker information, lifecycle events, recurring schedules, and publication records.

**RabbitMQ** distributes messages between the dispatcher and independent workers.

This separation means that RabbitMQ is not the only record of a job's existence or state. Jobs remain persisted even when message delivery or worker execution is interrupted.

---

## Architecture

TaskFlow follows a modular monorepo architecture with independently runnable applications.

### High-level architecture

```mermaid
flowchart TB
    Client[Client Application]

    subgraph TaskFlow
        API[Fastify REST API]
        Dispatcher[Outbox Dispatcher]
        Scheduler[Recurring Schedule Scheduler]

        subgraph Workers
            W1[Worker 1]
            W2[Worker 2]
            WN[Worker N]
        end
    end

    DB[(PostgreSQL)]
    MQ[(RabbitMQ)]

    Client --> API
    API --> DB

    DB --> Dispatcher
    Dispatcher --> MQ

    Scheduler --> DB
    Scheduler -->|Creates jobs and outbox events| DB

    MQ --> W1
    MQ --> W2
    MQ --> WN

    W1 --> DB
    W2 --> DB
    WN --> DB

    W1 --> H1[Registered Handlers]
    W2 --> H2[Registered Handlers]
    WN --> HN[Registered Handlers]
```

### Application responsibilities

| Application | Responsibility                                                               |
| ----------- | ---------------------------------------------------------------------------- |
| API         | Accepts job and recurring-schedule requests and exposes management endpoints |
| Dispatcher  | Reads pending outbox records and publishes messages to RabbitMQ              |
| Scheduler   | Calculates and generates due recurring job occurrences                       |
| Worker      | Consumes messages, claims jobs, executes handlers, and records outcomes      |

### Shared packages

| Package               | Responsibility                                                          |
| --------------------- | ----------------------------------------------------------------------- |
| `@taskflow/config`    | Shared environment and configuration utilities                          |
| `@taskflow/database`  | PostgreSQL pool, transactions, and migrations                           |
| `@taskflow/messaging` | RabbitMQ connections, queues, publishers, consumers, and retry handling |
| `@taskflow/shared`    | Shared types, constants, and utilities                                  |

---

## Job Processing Workflow

A typical job follows this execution path:

1. A client submits a job through `POST /jobs`.
2. The API validates the request.
3. PostgreSQL stores the job and its outbox event in a database transaction.
4. The dispatcher claims pending outbox events.
5. The dispatcher publishes messages to RabbitMQ using publisher confirms.
6. RabbitMQ delivers the message to an available worker.
7. The worker attempts to claim the job in PostgreSQL.
8. The worker creates an execution-attempt record.
9. The registered handler executes the requested operation.
10. The worker persists the execution result and lifecycle events.
11. The worker acknowledges the RabbitMQ delivery after its processing path has been safely completed or rescheduled.

### Sequence diagram

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant DB as PostgreSQL
    participant D as Dispatcher
    participant MQ as RabbitMQ
    participant W as Worker
    participant H as Handler

    C->>A: POST /jobs
    A->>DB: Insert job + outbox event
    DB-->>A: Transaction committed
    A-->>C: Job accepted

    D->>DB: Claim pending outbox events
    D->>MQ: Publish job message
    MQ-->>D: Publisher confirmation
    D->>DB: Mark outbox event published

    MQ->>W: Deliver job message
    W->>DB: Atomically claim job
    W->>DB: Create attempt record
    W->>H: Execute handler

    H-->>W: Result or error
    W->>DB: Persist job outcome
    W->>MQ: Acknowledge delivery
```

---

## Job Lifecycle and Statuses

The `jobs` table is the authoritative source of job state.

| Status            | Meaning                                         |
| ----------------- | ----------------------------------------------- |
| `pending`         | Job is waiting to be dispatched or executed     |
| `queued`          | Job has entered the queue-processing workflow   |
| `running`         | A worker currently owns the execution           |
| `completed`       | Job completed successfully                      |
| `failed`          | Job execution failed                            |
| `retry_scheduled` | Another execution attempt has been scheduled    |
| `dead`            | Job exhausted its allowed attempts              |
| `cancelled`       | Job was cancelled                               |
| `scheduled`       | Job is waiting for its scheduled execution time |

A job's lifecycle depends on its execution result, retry configuration, scheduling time, and cancellation state.

---

## Scheduling

TaskFlow supports both individual scheduled jobs and recurring job definitions.

### Delayed and future execution

Jobs can be configured for execution at a future timestamp.

The dispatcher respects the job's availability time and does not intentionally publish it before it becomes eligible.

### Priority-based dispatching

Each job has a priority between `0` and `10`.

Higher-priority messages are configured to receive preferential treatment through RabbitMQ's priority queue.

Example:

| Priority | Example                       |
| -------: | ----------------------------- |
|       10 | Critical background operation |
|        8 | High-priority report          |
|        5 | Standard background task      |
|        2 | Low-priority cleanup          |
|        0 | Default priority              |

Priority determines dispatch preference; it does not guarantee that a higher-priority job will interrupt a job already running.

### Recurring schedules

Recurring schedules use standard five-field cron expressions and an explicit IANA timezone.

Example:

```text
0 9 * * *
```

This represents a schedule that runs every day at 9:00 AM in its configured timezone.

Supported schedule properties include:

- Schedule name.
- Job type.
- JSON payload.
- Priority.
- Maximum attempts.
- Cron expression.
- Timezone.
- Start timestamp.
- Optional end timestamp.
- Next execution timestamp.
- Previous execution timestamp.
- Schedule status.

Example:

```json
{
  "scheduleName": "Daily Report",
  "jobType": "generate_report",
  "payload": {
    "reportType": "daily"
  },
  "priority": 5,
  "maxAttempts": 3,
  "cronExpression": "0 9 * * *",
  "timezone": "Asia/Kolkata",
  "startsAt": "2026-12-04T00:00:00.000Z"
}
```

Each due occurrence creates an independent job and a recurring-run history record.

The job, outbox event, run record, and schedule advancement are written atomically in a database transaction.

**Missed occurrence handling:** The scheduler calculates the next occurrence from the previous scheduled timestamp rather than simply skipping to the current time. Missed occurrences are therefore caught up after scheduler downtime.

The scheduler uses PostgreSQL row locking with `FOR UPDATE SKIP LOCKED` to coordinate multiple scheduler processes safely.

Recurring schedule statuses:

- `active`
- `paused`
- `completed`
- `cancelled`

Cancellation preserves schedule and execution history.

---

## Reliability and Fault Tolerance

Reliability is one of TaskFlow's central architectural concerns.

### 1. Transactional Outbox Pattern

A common distributed-systems problem occurs when a database transaction succeeds but publishing its corresponding RabbitMQ message fails.

TaskFlow addresses this using the transactional outbox pattern.

When a job is created:

- The job is inserted into PostgreSQL.
- Its corresponding outbox event is inserted in the same transaction.
- The dispatcher later publishes the event.
- The event is marked published after broker confirmation.

This prevents a committed job from losing its durable publication intent.

### 2. Idempotency

Job creation supports an idempotency key.

If a client submits the same request again with the same key and matching request data, TaskFlow returns the existing job instead of creating another one.

Reusing the same key with different request data results in an idempotency conflict.

This protects the job-creation operation against duplicate client submissions.

### 3. Atomic Job Claiming

Workers use database-backed ownership checks and transactional state transitions.

This prevents multiple workers from successfully claiming the same running job simultaneously.

### 4. Worker Heartbeats

Workers periodically update their heartbeat records in PostgreSQL.

The worker configuration includes a heartbeat interval of approximately 10 seconds.

Stale workers can be identified when their heartbeat exceeds the configured stale threshold.

### 5. Lease-Based Recovery

Job execution uses leases rather than indefinite ownership.

A worker periodically renews its execution lease. If the worker disappears and the lease expires, the recovery service can identify the abandoned execution.

The recovery workflow records the interrupted attempt and either schedules another attempt or marks the job dead when the retry limit is exhausted.

### 6. Retry Handling

TaskFlow separates job execution failures from RabbitMQ infrastructure failures.

**Job-level retries**

- Failed attempts are persisted.
- Retry scheduling uses exponential backoff.
- The backoff has a configured upper limit.
- Exhausted jobs enter the dead state.

**Infrastructure-level retries**

- Retry messages use a dedicated RabbitMQ retry path.
- The retry queue uses a 5-second TTL delay.
- Infrastructure retries are bounded to five retries.
- Publisher confirms are used before acknowledging the original delivery.
- Exhausted messages are routed to dead-letter handling.

### 7. Cancellation

Pending and scheduled jobs can be cancelled.

For running jobs, the API records a cancellation request so the worker can observe and handle it during execution.

### 8. Graceful Shutdown

Workers stop accepting new deliveries, wait for in-flight work subject to a shutdown timeout, stop background services, update worker status, and close their infrastructure connections.

The scheduler also supports graceful shutdown.

### 9. Exactly-Once Execution Is Not Claimed

TaskFlow uses **at-least-once message delivery**.

A worker could complete an external operation and crash before acknowledging its RabbitMQ message. The message may then be delivered again.

Consequently, TaskFlow does not claim exactly-once execution across arbitrary external services.

Handlers that perform external side effects should be designed to be idempotent. The project also includes database-backed job-effect tracking to help prevent duplicate effects where the handler integrates with that mechanism.

---

## RabbitMQ Topology

The messaging package configures the main job-processing path and supporting retry/dead-letter infrastructure.

| Component            | Name                     |
| -------------------- | ------------------------ |
| Main exchange        | `taskflow.jobs.exchange` |
| Main queue           | `taskflow.jobs`          |
| Main routing key     | `taskflow.jobs`          |
| Dead-letter exchange | `taskflow.jobs.dlx`      |
| Dead-letter queue    | `taskflow.jobs.dead`     |

The retry path uses a dedicated retry queue and routing configuration.

RabbitMQ priority support is configured for the main job queue with priority levels up to 10.

The dispatcher and retry publisher use confirmation channels to make publication outcomes explicit.

---

## REST API Reference

The API is built with Fastify and validates incoming requests using Zod.

**Base URL (local development):**

```text
http://localhost:3000
```

All job and recurring-schedule routes below are relative to this base URL.

### Health

| Method | Endpoint  | Description       |
| ------ | --------- | ----------------- |
| GET    | `/health` | Checks API health |

### Job endpoints

| Method | Endpoint             | Description                          |
| ------ | -------------------- | ------------------------------------ |
| POST   | `/jobs`              | Create a job                         |
| GET    | `/jobs`              | List jobs                            |
| GET    | `/jobs/:jobId`       | Retrieve a job                       |
| DELETE | `/jobs/:jobId`       | Cancel a job or request cancellation |
| POST   | `/jobs/:jobId/retry` | Manually retry an eligible job       |

### 1. Create a job

```http
POST /jobs
Content-Type: application/json
```

Example request:

```json
{
  "jobType": "send_email",
  "payload": {
    "to": "user@example.com",
    "subject": "Welcome",
    "body": "Welcome to TaskFlow"
  },
  "priority": 5,
  "maxAttempts": 3,
  "idempotencyKey": "welcome-email-user-123"
}
```

| Field            | Type    | Description                                   |
| ---------------- | ------- | --------------------------------------------- |
| `jobType`        | string  | Registered handler identifier                 |
| `payload`        | object  | Handler input data; defaults to `{}`          |
| `priority`       | integer | Priority from 0 to 10                         |
| `maxAttempts`    | integer | Maximum job execution attempts; defaults to 3 |
| `idempotencyKey` | string  | Optional unique request key                   |

**Response:** `202 Accepted` for a newly created job.

A repeated matching idempotency request returns the existing job rather than creating another. A conflicting reuse of the key returns a conflict response.

### 2. List jobs

```http
GET /jobs?page=1&limit=10&status=completed
```

Supported query parameters:

| Parameter | Type    |  Default | Description                 |
| --------- | ------- | -------: | --------------------------- |
| `page`    | integer |        1 | Page number                 |
| `limit`   | integer |       10 | Items per page; maximum 100 |
| `status`  | string  | Optional | Filter by job status        |

The response contains a `data` array and pagination metadata:

```json
{
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 10,
    "totalItems": 0,
    "totalPages": 0,
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### 3. Retrieve a job

```http
GET /jobs/{jobId}
```

Returns the job's details, including:

- Job ID and type.
- Status.
- Payload.
- Priority.
- Attempts and maximum attempts.
- Scheduled execution timestamp.
- Result.
- Last error.
- Creation and update timestamps.
- Completion timestamp.

Returns `404 Not Found` when the job does not exist.

### 4. Cancel a job

```http
DELETE /jobs/{jobId}
```

Cancellation behavior depends on the current state:

- Pending or scheduled jobs can be cancelled.
- Running jobs receive a cancellation request.
- Already-cancelled jobs are handled idempotently.
- Non-cancellable states return `409 Conflict`.

### 5. Manually retry a job

```http
POST /jobs/{jobId}/retry
```

Eligible jobs in `failed` or `dead` state can be returned to `pending` for another execution.

A job in an ineligible state returns `409 Conflict`.

---

### Recurring schedule endpoints

| Method | Endpoint                                  | Description                 |
| ------ | ----------------------------------------- | --------------------------- |
| POST   | `/recurring-schedules`                    | Create a recurring schedule |
| GET    | `/recurring-schedules`                    | List schedules              |
| GET    | `/recurring-schedules/:scheduleId`        | Retrieve a schedule         |
| POST   | `/recurring-schedules/:scheduleId/pause`  | Pause a schedule            |
| POST   | `/recurring-schedules/:scheduleId/resume` | Resume a paused schedule    |
| DELETE | `/recurring-schedules/:scheduleId`        | Cancel a schedule           |
| GET    | `/recurring-schedules/:scheduleId/runs`   | Retrieve execution history  |

### 1. Create a recurring schedule

```http
POST /recurring-schedules
Content-Type: application/json
```

Example request:

```json
{
  "scheduleName": "Daily Report",
  "jobType": "generate_report",
  "payload": {
    "reportType": "daily"
  },
  "priority": 5,
  "maxAttempts": 3,
  "cronExpression": "0 9 * * *",
  "timezone": "Asia/Kolkata",
  "startsAt": "2026-12-04T00:00:00.000Z"
}
```

**Response:** `201 Created`.

The response includes the generated schedule ID, configuration, next run time, and schedule status.

### 2. List recurring schedules

```http
GET /recurring-schedules?page=1&limit=10&status=active
```

Supported query parameters:

- `page`
- `limit`
- `status`: `active`, `paused`, `completed`, or `cancelled`

The response includes schedule data and pagination metadata.

### 3. Retrieve a recurring schedule

```http
GET /recurring-schedules/{scheduleId}
```

Returns schedule configuration, next execution time, last execution time, and current status.

### 4. Pause a schedule

```http
POST /recurring-schedules/{scheduleId}/pause
```

Pausing prevents future occurrences from being generated while the schedule is paused.

### 5. Resume a schedule

```http
POST /recurring-schedules/{scheduleId}/resume
```

Resumes a paused schedule. Missed occurrences are eligible for catch-up processing.

### 6. Cancel a schedule

```http
DELETE /recurring-schedules/{scheduleId}
```

Cancellation is a soft state transition. The schedule history is preserved.

### 7. Retrieve recurring execution history

```http
GET /recurring-schedules/{scheduleId}/runs?page=1&limit=10
```

Returns individual generated occurrences, including:

- Run ID.
- Schedule ID.
- Scheduled timestamp.
- Generated job ID.
- Creation timestamp.

### API error handling

The API uses structured error responses for validation failures, invalid IDs, missing resources, and invalid state transitions.

Common HTTP status codes include:

| Status | Meaning                                |
| -----: | -------------------------------------- |
|    200 | Successful retrieval or operation      |
|    201 | Resource created                       |
|    202 | Job accepted                           |
|    400 | Invalid request or parameters          |
|    404 | Resource not found                     |
|    409 | State conflict or idempotency conflict |

---

## Database Design

PostgreSQL is the authoritative data store for TaskFlow.

The schema is organized around job persistence, execution history, worker ownership, event tracking, reliable publication, and recurring scheduling.

### Main database tables

| Table                     | Purpose                                               |
| ------------------------- | ----------------------------------------------------- |
| `jobs`                    | Stores authoritative job records                      |
| `workers`                 | Stores worker registrations and heartbeat information |
| `job_attempts`            | Stores individual execution attempts                  |
| `job_events`              | Stores job lifecycle and state-transition history     |
| `outbox_events`           | Stores durable events awaiting publication            |
| `job_effects`             | Tracks job effects using unique effect keys           |
| `recurring_schedules`     | Stores recurring schedule definitions                 |
| `recurring_schedule_runs` | Stores individual generated occurrences               |

### Important columns

**`jobs`**

- `job_id`
- `job_type`
- `payload`
- `status`
- `priority`
- `attempts`
- `total_attempts`
- `max_attempts`
- `run_at`
- `requested_run_at`
- `locked_by`
- `locked_at`
- `lease_expires_at`
- `completed_at`
- `last_error`
- `result`
- `idempotency_key`
- `cancel_requested_at`
- `created_at`
- `updated_at`

**`workers`**

- `worker_id`
- `worker_name`
- `hostname`
- `status`
- `last_heartbeat_at`
- `metadata`
- `created_at`
- `updated_at`

**`job_attempts`**

- `attempt_id`
- `job_id`
- `worker_id`
- `attempt_number`
- `status`
- `started_at`
- `finished_at`
- `error_message`
- `result`
- `created_at`

**`job_events`**

- `event_id`
- `job_id`
- `worker_id`
- `event_type`
- `previous_status`
- `new_status`
- `actor_type`
- `metadata`
- `created_at`

**`outbox_events`**

- `outbox_id`
- `aggregate_type`
- `aggregate_id`
- `event_type`
- `payload`
- `status`
- `attempts`
- `available_at`
- `locked_at`
- `locked_by`
- `published_at`
- `last_error`
- `created_at`
- `updated_at`

**`recurring_schedules`**

- `schedule_id`
- `schedule_name`
- `job_type`
- `payload`
- `priority`
- `max_attempts`
- `cron_expression`
- `timezone`
- `starts_at`
- `ends_at`
- `next_run_at`
- `last_run_at`
- `status`
- `created_at`
- `updated_at`

**`recurring_schedule_runs`**

- `run_id`
- `schedule_id`
- `scheduled_for`
- `job_id`
- `created_at`

### Important database constraints

The database enforces important integrity rules, including:

- Unique job IDs.
- Unique idempotency keys when supplied.
- Unique attempt numbers per job.
- Unique recurring occurrence timestamps per schedule.
- Unique generated job references in recurring run history.
- Job priority between 0 and 10.
- Valid job and schedule statuses.
- Valid schedule start and end ranges.
- Valid maximum-attempt ranges.

Indexes support job dispatch, lease recovery, worker monitoring, outbox processing, and execution-history queries.

---

## Entity Relationship Diagram

The following diagram represents the logical database relationships.

```mermaid
erDiagram
    WORKERS ||--o{ JOBS : "owns through locked_by"
    WORKERS ||--o{ JOB_ATTEMPTS : "executes"
    WORKERS ||--o{ JOB_EVENTS : "acts on"

    JOBS ||--o{ JOB_ATTEMPTS : "has"
    JOBS ||--o{ JOB_EVENTS : "records"
    JOBS ||--o{ JOB_EFFECTS : "tracks"

    RECURRING_SCHEDULES ||--o{ RECURRING_SCHEDULE_RUNS : "generates"
    JOBS ||--o| RECURRING_SCHEDULE_RUNS : "generated job"

    JOBS {
        uuid job_id PK
        varchar job_type
        jsonb payload
        varchar status
        integer priority
        integer attempts
        integer total_attempts
        integer max_attempts
        timestamptz run_at
        timestamptz requested_run_at
        uuid locked_by FK
        timestamptz lease_expires_at
        text idempotency_key
    }

    WORKERS {
        uuid worker_id PK
        varchar worker_name
        text hostname
        varchar status
        timestamptz last_heartbeat_at
        jsonb metadata
    }

    JOB_ATTEMPTS {
        uuid attempt_id PK
        uuid job_id FK
        uuid worker_id FK
        integer attempt_number
        varchar status
        timestamptz started_at
        timestamptz finished_at
    }

    JOB_EVENTS {
        uuid event_id PK
        uuid job_id FK
        uuid worker_id FK
        varchar event_type
        varchar previous_status
        varchar new_status
        jsonb metadata
    }

    JOB_EFFECTS {
        uuid job_id FK
        varchar effect_key
    }

    OUTBOX_EVENTS {
        uuid outbox_id PK
        varchar aggregate_type
        uuid aggregate_id
        varchar event_type
        jsonb payload
        varchar status
    }

    RECURRING_SCHEDULES {
        uuid schedule_id PK
        varchar schedule_name
        varchar cron_expression
        varchar timezone
        timestamptz next_run_at
        timestamptz last_run_at
        varchar status
    }

    RECURRING_SCHEDULE_RUNS {
        uuid run_id PK
        uuid schedule_id FK
        timestamptz scheduled_for
        uuid job_id FK
    }
```

**Relationship notes:**

- A worker can own multiple jobs over time.
- A job can have multiple execution attempts.
- A job can have multiple lifecycle events.
- A worker can execute multiple attempts and generate multiple events.
- A recurring schedule can generate multiple run records.
- Each recurring run references one generated job.
- `outbox_events.aggregate_id` is a generic aggregate reference rather than a declared foreign key to `jobs`.

---

## Project Structure

```text
TaskFlow/
│
├── apps/
│   ├── api/
│   │   ├── scripts/
│   │   └── src/
│   │       ├── config/
│   │       ├── features/
│   │       │   ├── health/
│   │       │   ├── jobs/
│   │       │   └── recurring-schedules/
│   │       ├── shared/
│   │       ├── app.ts
│   │       └── server.ts
│   │
│   ├── dispatcher/
│   │   ├── scripts/
│   │   └── src/
│   │       ├── config/
│   │       ├── features/
│   │       │   └── outbox-publisher/
│   │       └── index.ts
│   │
│   ├── scheduler/
│   │   ├── scripts/
│   │   └── src/
│   │       ├── features/
│   │       │   ├── cron/
│   │       │   └── recurring-schedules/
│   │       └── index.ts
│   │
│   └── worker/
│       ├── scripts/
│       └── src/
│           ├── config/
│           ├── features/
│           │   ├── execution/
│           │   ├── handlers/
│           │   └── recovery/
│           └── index.ts
│
├── packages/
│   ├── config/
│   ├── database/
│   │   ├── migrations/
│   │   ├── scripts/
│   │   └── src/
│   ├── messaging/
│   │   ├── scripts/
│   │   └── src/
│   └── shared/
│
├── docker-compose.yml
├── package.json
├── package-lock.json
├── tsconfig.base.json
└── README.md
```

---

## Getting Started

### Prerequisites

Install the following:

- Node.js 24.x
- npm
- Docker
- Docker Compose
- Git

The project was developed and validated with Node.js `v24.15.0` and npm `11.12.1`.

### 1. Clone the repository

```bash
git clone https://github.com/SUBHA-SHIL/TaskFlow.git
cd TaskFlow
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a local `.env` file in the project root.

Use the variable names and settings expected by the application's configuration modules. See the [Environment Configuration](#environment-configuration) section.

Do not commit real credentials or secrets.

### 4. Start PostgreSQL and RabbitMQ

```bash
docker compose up -d
```

Check the running containers:

```bash
docker ps
```

Local infrastructure uses:

| Service                | Host port | Container port |
| ---------------------- | --------: | -------------: |
| PostgreSQL             |      5433 |           5432 |
| RabbitMQ AMQP          |      5672 |           5672 |
| RabbitMQ Management UI |     15672 |          15672 |

RabbitMQ management interface:

```text
http://localhost:15672
```

### 5. Run database migrations

```bash
npm run migrate:up --workspace=@taskflow/database
```

This applies the versioned database migrations.

### 6. Build the project

```bash
npm run build
```

---

## Environment Configuration

The project uses environment-based configuration so credentials and infrastructure settings are not hardcoded in application source.

Confirmed environment variables include:

| Variable            | Purpose                      |
| ------------------- | ---------------------------- |
| `DATABASE_URL`      | PostgreSQL connection string |
| `RABBITMQ_USER`     | RabbitMQ username            |
| `RABBITMQ_PASSWORD` | RabbitMQ password            |
| `RABBITMQ_HOST`     | RabbitMQ hostname            |

Additional application-specific settings are defined in the configuration modules under `apps/*/src/config`.

Keep the `.env` file local and never commit credentials.

---

## Running the Applications

Run each application in a separate terminal from the repository root.

### API

```bash
npm run dev --workspace=@taskflow/api
```

Local API:

```text
http://localhost:3000
```

### Dispatcher

```bash
npm run dev --workspace=@taskflow/dispatcher
```

### Scheduler

```bash
npm run dev --workspace=@taskflow/scheduler
```

### Worker

```bash
npm run dev --workspace=@taskflow/worker
```

The API, dispatcher, scheduler, and workers are separate processes. They can be started and stopped independently, provided their required infrastructure is available.

---

## Database Migrations

Database schema changes are maintained as versioned migration files under:

```text
packages/database/migrations/
```

Apply pending migrations:

```bash
npm run migrate:up --workspace=@taskflow/database
```

The migration history is maintained in PostgreSQL using the `taskflow_migrations` migration table.

---

## Testing

TaskFlow includes workspace tests and dedicated integration scripts for important distributed-system workflows.

### Complete workspace test suite

```bash
npm test
```

### Integration tests

Retry-priority processing:

```bash
npm run test:integration:retry-priority
```

Delayed scheduling:

```bash
npm run test:integration:delayed-scheduling
```

Recurring schedule processing:

```bash
npm run test:integration:recurring-schedule
```

Recurring schedule API:

```bash
npm run test:integration:recurring-schedules
```

### Code quality checks

Run ESLint:

```bash
npm run lint
```

Check formatting:

```bash
npm run format:check
```

Format the code:

```bash
npx prettier --write .
```

### TypeScript and production build

```bash
npm run typecheck
npm run build
```

### Important verified test scenarios

- Duplicate job execution prevention.
- Duplicate RabbitMQ message acknowledgement.
- Transaction rollback failure handling.
- Transaction commit failure handling.
- Retry and retry-priority behavior.
- Delayed job publication.
- Recurring schedule occurrence generation.
- Recurring schedule history.
- Schedule pause, resume, and cancellation.
- API validation and missing-resource handling.
- Build, typecheck, lint, and formatting checks.

The complete workspace suite and the listed scheduling/retry integration checks have passed during project verification.

---

## Important Design Decisions

| Design decision                   | Reason                                                               |
| --------------------------------- | -------------------------------------------------------------------- |
| PostgreSQL as the source of truth | Durable and transactionally consistent job state                     |
| RabbitMQ for message transport    | Decoupled asynchronous execution                                     |
| Transactional outbox              | Prevents loss of publication intent                                  |
| Publisher confirms                | Confirms broker acceptance before marking publication complete       |
| At-least-once delivery            | Supports recovery from interrupted message processing                |
| Database-backed claiming          | Prevents concurrent workers from claiming the same job               |
| Execution leases                  | Allows abandoned work to be detected                                 |
| Worker heartbeats                 | Helps identify stale workers                                         |
| Exponential backoff               | Prevents immediate repeated execution after failures                 |
| Idempotency keys                  | Prevents duplicate job creation from repeated client requests        |
| Separate scheduler process        | Keeps recurring scheduling independent from API and worker execution |
| PostgreSQL row locking            | Coordinates concurrent scheduler processes                           |

---

## Limitations and Future Improvements

TaskFlow demonstrates a substantial set of backend and distributed-systems concepts. It is not presented as a fully production-hardened commercial platform.

Potential next improvements include:

- Prometheus metrics and Grafana dashboards.
- Load, stress, and throughput testing.
- CI/CD automation.
- Cloud deployment and production infrastructure configuration.
- Authentication and authorization.
- Rate limiting and tenant isolation.
- Structured centralized observability and alerting.
- More extensive operational runbooks.
- A management dashboard for jobs, workers, and schedules.

These are future improvements, not claims of already implemented functionality.

---

## Engineering Concepts Demonstrated

TaskFlow brings several important backend engineering concepts together:

| Concept                    | Implementation                                               |
| -------------------------- | ------------------------------------------------------------ |
| REST API design            | Fastify and Zod                                              |
| Relational database design | PostgreSQL and migrations                                    |
| Distributed architecture   | Independent API, dispatcher, scheduler, and workers          |
| Message-driven processing  | RabbitMQ                                                     |
| Reliable event publishing  | Transactional outbox                                         |
| Concurrency control        | PostgreSQL transactions and row locking                      |
| Fault tolerance            | Heartbeats, leases, and recovery                             |
| Retry engineering          | Exponential backoff and bounded retries                      |
| Idempotency                | Idempotency keys and duplicate execution protection          |
| Scheduling                 | Delayed jobs, priorities, and cron-based recurring schedules |
| Testing                    | Integration and failure-path testing                         |
| Maintainability            | TypeScript monorepo and feature-based organization           |

---

## Author

**Subha Shil**

- GitHub: [SUBHA-SHIL](https://github.com/SUBHA-SHIL)
- LinkedIn: [subha-shil](https://linkedin.com/in/subha-shil)
- Portfolio: [subhaportfolio.onrender.com](https://subhaportfolio.onrender.com)

---

## Project

**TaskFlow — Distributed, Fault-Tolerant Background Job Processing System**

Built to explore reliable asynchronous processing, distributed execution, database consistency, scheduling, and fault-tolerant backend architecture.
