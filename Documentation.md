# TaskFlow --- Project Documentation

**File name:** `TaskFlow_Project_Documentation.md`\
**Project:** TaskFlow\
**Description:** A distributed, fault-tolerant background job processing
system\
**Primary focus:** Backend engineering, asynchronous processing,
reliability, scheduling, and distributed-system design

------------------------------------------------------------------------

## 1. Project Overview

TaskFlow is a backend system for submitting, scheduling, distributing,
and executing background jobs. It allows a client to request work
without keeping an API request open until the work finishes.

The API accepts a job and persists its state in PostgreSQL. A dispatcher
publishes eligible jobs to RabbitMQ. Worker processes consume messages
and execute the corresponding handlers. A scheduler handles delayed and
recurring work. PostgreSQL remains the authoritative store for job and
schedule state; RabbitMQ is used for asynchronous message transport.

The system is designed around separate services so that accepting
requests, publishing work, scheduling work, and executing work can scale
and fail independently.

### 1.1 Problem it solves

Some operations take too long or are unreliable to perform inside a
normal HTTP request. Examples include sending emails, generating
reports, processing uploaded data, and calling external services.

Executing such work directly in an API request can: - Keep client
connections open for too long. - Make API latency depend on the duration
of the task. - Cause a request to fail when a downstream service is slow
or unavailable. - Lose work if the application process stops at the
wrong moment. - Make retries, prioritization, delayed execution, and
operational monitoring difficult.

TaskFlow moves this work into a background-processing pipeline. The API
can acknowledge job submission while independent workers execute the
task asynchronously.

### 1.2 Main capabilities

-   Create and retrieve jobs through a REST API.
-   List jobs with pagination and status filtering.
-   Cancel and manually retry eligible jobs.
-   Idempotent job creation using an idempotency key.
-   Job priorities from `0` to `10`.
-   Delayed job execution.
-   Recurring schedules using cron expressions and IANA timezones.
-   Catch-up handling for missed recurring occurrences.
-   Durable job persistence in PostgreSQL.
-   Asynchronous message delivery through RabbitMQ.
-   Transactional Outbox Pattern for reliable publication.
-   Automatic retry handling and dead-letter routing.
-   Worker registration and heartbeat monitoring.
-   Lease-based recovery of work assigned to stale or crashed workers.
-   Job-attempt and job-event tracking.
-   Job-effect records for protecting application-level side effects.
-   Docker-based local infrastructure.
-   Automated unit and integration tests.

------------------------------------------------------------------------

## 2. Technology Stack

  -----------------------------------------------------------------------
  Area                    Technology              Responsibility
  ----------------------- ----------------------- -----------------------
  Runtime :                Node.js      ---           Executes backend
                                                  services

  Language:                 TypeScript    ---     Static typing and
                                                  maintainable
                                                  application code

  HTTP framework:           Fastify     ---        REST API

  Validation:               Zod       ---          Request and
                                                  configuration
                                                  validation

  Database:                 PostgreSQL     ---         Durable system of
                                                       record

  Message broker:           RabbitMQ        ---        Asynchronous
                                                       job-message transport

  Containers:               Docker and Docker  ---     Local infrastructure
                          Compose                 

  Package management:       npm workspaces     ---     Monorepo dependency and
                                                       script management

  Formatting:               Prettier        ---        Consistent source
                                                       formatting

  Linting:                  ESLint         ---         Static code-quality
                                                       checks

  Testing:                  Project test scripts  ---  Behavior and
                          and integration tests        reliability
                                                       verification
  -----------------------------------------------------------------------

The recorded development environment used Node.js 24, npm 11, PostgreSQL
17, RabbitMQ 4, TypeScript 6, ESLint 10, and Prettier 3. Exact versions
can change as dependencies are updated.

------------------------------------------------------------------------

## 3. Repository Structure

TaskFlow is organized as an npm-workspaces monorepo.

``` text
TaskFlow/
├── apps/
│   ├── api/             # HTTP API and job-management endpoints
│   ├── dispatcher/     # Publishes persisted outbox events to RabbitMQ
│   ├── scheduler/      # Finds and creates due scheduled/recurring jobs
│   └── worker/         # Consumes messages and executes job handlers
│
├── packages/
│   ├── config/         # Shared configuration and environment handling
│   ├── database/       # PostgreSQL access, migrations, transactions
│   ├── messaging/      # RabbitMQ topology and message-publishing/consuming logic
│   └── shared/         # Shared types, constants, and utilities
│
├── docker-compose.yml  # Local infrastructure definition
├── package.json       # Workspace and root scripts
├── tsconfig.base.json # Shared TypeScript configuration
└── README.md
```

This is a logical overview of the repository. Individual source-file
names and exact subdirectories may evolve; consult the current checkout
for the authoritative file tree.

### 3.1 Why a monorepo?

The services share types, configuration, database access, and messaging
logic. Keeping them in one repository makes it easier to: - Share common
packages without duplicating code. - Apply consistent TypeScript and
linting rules. - Run builds and tests across workspaces. - Coordinate
changes to message contracts and database models.

The applications remain separate runtime processes even though they live
in one repository.

------------------------------------------------------------------------

## 4. High-Level Architecture

``` mermaid
flowchart LR
    Client[Client Application]
    API[Fastify API]
    DB[(PostgreSQL)]
    Outbox[Outbox Events]
    Dispatcher[Dispatcher]
    MQ[RabbitMQ]
    Worker[Worker Processes]
    Scheduler[Scheduler]

    Client -->|HTTP request| API
    API -->|Transaction: job + outbox| DB
    DB --> Outbox
    Outbox --> Dispatcher
    Dispatcher -->|Publish with confirms| MQ
    MQ -->|Job message| Worker
    Worker -->|Update status, attempts, events| DB
    Scheduler -->|Read schedules / create due jobs| DB
    Scheduler -->|Persist job + outbox atomically| DB
```

### 4.1 Service responsibilities

**API** - Receives HTTP requests. - Validates request data. - Creates
and manages jobs and recurring schedules. - Persists changes in
PostgreSQL. - Returns job or schedule information to clients. - Does not
perform the long-running job handler work inside the HTTP request.

**Dispatcher** - Claims unpublished outbox events. - Loads authoritative
job information from PostgreSQL. - Publishes messages to RabbitMQ. -
Uses publisher confirms. - Marks events as published after successful
publication. - Retries/reconnects when the broker is unavailable.

**Scheduler** - Evaluates delayed and recurring work. - Supports cron
expressions and IANA timezone identifiers. - Handles missed occurrences
through catch-up behavior. - Creates due jobs and their outbox events
transactionally. - Uses database locking to coordinate schedule
processing.

**Worker** - Registers itself in the database. - Consumes job
messages. - Runs the registered handler for the job type. - Tracks
attempts and job state. - Sends periodic heartbeats. - Renews execution
leases. - Handles cancellation and graceful shutdown. - Allows
stale-worker recovery to reclaim work after a worker failure.

**PostgreSQL** - Stores durable job, attempt, event, worker, outbox,
effect, and schedule information. - Acts as the authoritative source of
job state.

**RabbitMQ** - Delivers messages asynchronously between the dispatcher
and workers. - Supports priority queues and retry/dead-letter routing. -
Is not the authoritative store for job state.

------------------------------------------------------------------------

## 5. Job Lifecycle

A typical job follows this lifecycle:

1.  A client sends `POST /jobs` to the API.
2.  The API validates the request.
3.  The API creates the job and its outbox event in one PostgreSQL
    transaction.
4.  The API returns an accepted response to the client.
5.  The dispatcher claims the outbox event.
6.  The dispatcher loads the job's authoritative type and priority from
    PostgreSQL.
7.  The dispatcher publishes a message to RabbitMQ and waits for
    publisher confirmation.
8.  A worker consumes the message.
9.  The worker claims/starts the job and records an attempt.
10. The worker runs the job handler.
11. The worker records success or failure and updates the job state.
12. If the job fails and attempts remain, retry handling makes it
    eligible for another attempt.
13. If attempts are exhausted, the job reaches a terminal failure/dead
    state.
14. Job attempts and events provide an execution history.

``` mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant P as PostgreSQL
    participant D as Dispatcher
    participant R as RabbitMQ
    participant W as Worker

    C->>A: POST /jobs
    A->>P: Transaction: insert job + outbox event
    P-->>A: Commit
    A-->>C: 202 Accepted (new job)
    D->>P: Claim unpublished outbox event
    P-->>D: Event and authoritative job data
    D->>R: Publish job message
    R-->>D: Publisher confirm
    D->>P: Mark outbox event published
    W->>R: Consume message
    W->>P: Start job / record attempt
    W->>W: Execute handler
    W->>P: Persist result and state
```

A message can be delivered more than once in an at-least-once system.
Therefore, handlers and state transitions must be designed to tolerate
duplicate delivery.

------------------------------------------------------------------------

## 6. REST API

The API is served by Fastify. The recorded local development URL is:

``` text
http://127.0.0.1:3000
```

### 6.1 Job endpoints

  -----------------------------------------------------------------------
  Method                  Endpoint                Purpose
  ----------------------- ----------------------- -----------------------
  `POST`                  `/jobs`                 Create a job or return
                                                  the existing idempotent
                                                  job

  `GET`                   `/jobs`                 List jobs, with
                                                  pagination and optional
                                                  status filtering

  `GET`                   `/jobs/:jobId`          Retrieve a job

  `POST`                  `/jobs/:jobId/cancel`   Request cancellation of
                                                  an eligible job

  `POST`                  `/jobs/:jobId/retry`    Request a retry of an
                                                  eligible job

  `GET`                   `/health`               Health endpoint
  -----------------------------------------------------------------------

The exact route parameter names and response schemas should be checked
against the current API source before using them as a formal external
API contract.

### 6.2 Job creation request

Illustrative request based on the implemented fields:

``` json
{
  "jobType": "send_email",
  "payload": {
    "to": "user@example.com",
    "subject": "Welcome"
  },
  "priority": 5,
  "maxAttempts": 3,
  "idempotencyKey": "welcome-email-user-123"
}
```

Field meanings:

  -----------------------------------------------------------------------
  Field                               Meaning
  ----------------------------------- -----------------------------------
  `jobType`                           Identifies the handler the worker
                                      should execute; maximum length 150
                                      characters

  `payload`                           JSON data required by the handler;
                                      defaults to an empty object

  `priority`                          Job priority from `0` to `10`;
                                      defaults to `0`

  `maxAttempts`                       Maximum configured attempts;
                                      defaults to `3`, valid range 1--100

  `idempotencyKey`                    Optional client key used to avoid
                                      creating duplicate jobs for the
                                      same logical request
  -----------------------------------------------------------------------

### 6.3 Creation responses

-   `202 Accepted`: a new job was created.
-   `200 OK`: an existing job was returned for a repeated idempotent
    request.
-   A conflict response is used when an idempotency key is reused with a
    different request.

The API's exact response body should be taken from the current response
type/schema. The important semantic distinction is that a repeated
matching request does not create a second job.

### 6.4 Cancellation and retry

Cancellation is only valid for jobs in cancellable states. A request
that cannot be applied returns a conflict response (`409`) according to
the implemented behavior.

Manual retry is exposed through the retry endpoint and is subject to the
job's current state and retry rules.

### 6.5 Recurring schedule endpoints

The API also exposes schedule management operations:

-   Create a recurring schedule.
-   List schedules.
-   Retrieve a schedule.
-   Pause a schedule.
-   Resume a schedule.
-   Cancel a schedule.
-   Retrieve schedule execution history.

Verify the precise route paths and HTTP verbs in the current `apps/api`
source before publishing a client SDK or external API reference.

------------------------------------------------------------------------

## 7. Job Status Model

The application uses the following job statuses:

  -----------------------------------------------------------------------
  Status                              Meaning
  ----------------------------------- -----------------------------------
  `pending`                           Job has been created and is
                                      awaiting dispatch/processing

  `queued`                            Job is queued for execution

  `running`                           A worker is executing the job

  `completed`                         Job completed successfully

  `failed`                            Job execution failed

  `retry_scheduled`                   Another attempt is scheduled after
                                      a failure

  `dead`                              Job has exhausted its allowed
                                      attempts or reached the dead state

  `cancelled`                         Job was cancelled

  `scheduled`                         Job is waiting for its requested
                                      future execution time
  -----------------------------------------------------------------------

A status describes the job's lifecycle. Attempt-level status and worker
status are separate concepts and are recorded independently.

------------------------------------------------------------------------

## 8. Transactional Outbox Pattern

### 8.1 The dual-write problem

Creating a job in PostgreSQL and publishing a message to RabbitMQ are
two separate operations. If the API commits the database transaction but
crashes before publishing the message, the job exists but no message may
reach RabbitMQ.

Reversing the order creates the opposite risk: a message could be
published even though the database transaction later fails.

### 8.2 TaskFlow's approach

TaskFlow writes the job and an outbox event in the same PostgreSQL
transaction:

``` text
BEGIN
  INSERT job
  INSERT outbox_event
COMMIT
```

The dispatcher later reads the outbox table and publishes the event to
RabbitMQ.

This ensures that a successfully committed job has a durable publication
record. The dispatcher can retry publication after transient failures.

### 8.3 Dispatcher coordination

The dispatcher claims events using PostgreSQL row locking with
`FOR UPDATE SKIP LOCKED`. This allows multiple dispatcher instances to
work without intentionally claiming the same locked row at the same
time.

The recorded implementation uses: - A 300-second outbox lock timeout. -
Publisher confirms. - Database-backed publication state. - Reconnection
backoff from 1 second up to 30 seconds.

### 8.4 What the Outbox does not guarantee

The Outbox Pattern does not make the entire system exactly-once. A
dispatcher can publish a message and fail before recording that
publication as complete. The event may then be published again.

Consumers must therefore be safe against duplicate delivery.

------------------------------------------------------------------------

## 9. Idempotency and Duplicate Processing

### 9.1 API idempotency

A client can supply an idempotency key when creating a job.

-   First request with a key: creates the job.
-   Repeated request with the same key and matching request data:
    returns the existing job.
-   Reuse of the same key with different request data: returns a
    conflict.

A concurrency test sent ten requests using the same key. The observed
result was one new-job response and nine existing-job responses, with
one job row and one outbox event.

### 9.2 Worker-side idempotency

Message brokers can redeliver messages. A worker may also complete a
side effect and crash before acknowledging the message or persisting all
completion state.

For that reason: - Do not assume a handler runs exactly once. - Make
handlers idempotent where possible. - Use stable identifiers for
external operations when the external provider supports idempotency. -
Use persisted effect records/unique constraints to prevent duplicate
application-level effects where appropriate.

TaskFlow includes a `job_effects` table with a unique constraint on
`(job_id, effect_key)`.

**Interview distinction:** API request idempotency prevents duplicate
job creation. Worker/handler idempotency protects execution and side
effects. They solve related but different problems.

------------------------------------------------------------------------

## 10. RabbitMQ Messaging

### 10.1 Main topology

The recorded messaging topology includes:

  Component               Name
  ----------------------- --------------------------
  Main exchange           `taskflow.jobs.exchange`
  Main queue              `taskflow.jobs`
  Main routing key        `taskflow.jobs`
  Dead-letter exchange    `taskflow.jobs.dlx`
  Dead-letter queue       `taskflow.jobs.dead`
  Retry routing pattern   `taskflow.jobs.retry.*`

The main queue is configured for priorities up to 10.

### 10.2 Message contract

The recorded job message contains:

``` json
{
  "jobId": "00000000-0000-0000-0000-000000000000",
  "jobType": "send_email",
  "priority": 5
}
```

The payload itself is stored in PostgreSQL and is retrieved by the
worker through the application's data-access logic; the recorded message
contract contains the job ID, job type, and priority.

### 10.3 Priority

Priority values range from `0` to `10`, with the database enforcing that
range. The queue supports a maximum priority of 10.

The dispatcher loads the authoritative priority from the jobs table
before publishing. Integration tests verified priority ordering through
the database and dispatcher pipeline.

### 10.4 Retry and dead-letter routing

The messaging layer includes retry routing and dead-letter handling: -
Retry routing keys use the `taskflow.jobs.retry.*` pattern. - The
recorded retry delay is 5,000 milliseconds. - Infrastructure retry count
is tracked with the `x-taskflow-retry-count` header. - The recorded
infrastructure retry limit is five. - Failed messages can be routed
through the dead-letter exchange/queue.

Distinguish infrastructure-level message retry from application-level
job attempts. They address different failure layers and should not be
described as the same counter.

------------------------------------------------------------------------

## 11. Worker Design and Failure Recovery

### 11.1 Worker registration

Workers register in PostgreSQL and report their liveness through
heartbeats.

Recorded defaults/configuration: - Worker identity example:
`taskflow-worker-SUBHA`. - Default concurrency: 5. - Heartbeat interval:
10 seconds. - Lease duration: 60 seconds. - Lease renewal interval: 20
seconds. - Lease recovery scan interval: 10 seconds. - Stale-worker
threshold: 30 seconds. - Cancellation polling interval: 1 second. -
Shutdown timeout: 30 seconds.

These values are implementation defaults from the documented development
state; environment configuration may override them.

### 11.2 Heartbeats

A heartbeat lets the system observe that a worker is still alive. If
heartbeats stop, the worker can be treated as stale after the configured
threshold.

A heartbeat is a liveness signal, not proof that every task is healthy
or making progress.

### 11.3 Leases

A worker obtains a time-bounded lease while executing work and renews it
periodically. If the worker crashes and stops renewing its lease,
recovery logic can identify the abandoned execution and make the job
eligible for recovery.

### 11.4 Crash recovery

A verified integration scenario: 1. Worker A began attempt 1. 2. Worker
A was terminated while processing. 3. The lease/worker recovery
mechanism detected the stale execution. 4. Another worker recovered the
job. 5. The job completed on attempt 2.

The test observed two total attempts and two attempt records.

### 11.5 Graceful and forced shutdown

Workers support a shutdown timeout. A forced shutdown does not falsely
mark a still-running worker as cleanly stopped; stale-worker recovery
can discover the lost worker through its liveness/lease state.

### 11.6 Cancellation

Workers periodically check whether a running job has been cancelled. The
handler context includes an `AbortSignal` (`signal`) so cooperative
handlers can respond to cancellation.

A handler must cooperate with cancellation for long-running work to stop
promptly. Cancellation cannot necessarily undo an external side effect
that has already happened.

------------------------------------------------------------------------

## 12. Job Attempts, Events, and Effects

TaskFlow separates the logical job from its individual executions.

**Jobs** - Represent the requested unit of work. - Hold the current
lifecycle state and configuration.

**Job attempts** - Represent individual execution attempts. - Allow the
system to track retries and recovery.

**Job events** - Record lifecycle events and provide an execution
history.

**Job effects** - Track application-level effects associated with a
job. - Include a uniqueness rule on `(job_id, effect_key)` to help
prevent duplicate effects.

This separation makes it possible to inspect not only the current job
status but also how the job reached that status.

------------------------------------------------------------------------

## 13. Delayed and Recurring Scheduling

### 13.1 Delayed jobs

A job can be requested for future execution. The system stores
scheduling information in PostgreSQL and the scheduler makes it eligible
for dispatch when due.

The schema includes `run_at` and `requested_run_at` fields for
execution-time information.

### 13.2 Recurring schedules

Recurring schedules define work that should be created repeatedly.

Recorded capabilities: - Five-field cron expressions. - IANA timezone
identifiers. - Active, paused, completed, and cancelled schedule
states. - Pause and resume operations. - Cancellation. - Schedule
execution history. - Catch-up behavior for missed occurrences.

### 13.3 Atomic schedule processing

Schedule processing creates the corresponding job, outbox event, and
schedule-run record within a database transaction. This prevents a
schedule run from being recorded separately from the job/outbox work it
is intended to create.

The scheduler uses `FOR UPDATE SKIP LOCKED` to coordinate concurrent
processing of due schedules.

### 13.4 Timezone considerations

A cron expression alone does not fully define a recurring schedule's
real-world timing. The timezone determines how the expression maps to
local calendar time, including daylight-saving transitions where
applicable.

TaskFlow stores an IANA timezone to make the schedule's intended
timezone explicit.

------------------------------------------------------------------------

## 14. Database Design

The following tables are part of the documented schema:

  -----------------------------------------------------------------------
  Table                               Responsibility
  ----------------------------------- -----------------------------------
  `jobs`                              Stores job definitions, payload,
                                      status, priority, attempts, and
                                      scheduling fields

  `workers`                           Stores worker registration and
                                      liveness/status information

  `job_attempts`                      Stores individual execution
                                      attempts

  `job_events`                        Stores job lifecycle events

  `outbox_events`                     Stores durable events waiting to be
                                      published

  `job_effects`                       Tracks effects associated with jobs

  `recurring_schedules`               Stores recurring schedule
                                      definitions

  `recurring_schedule_runs`           Stores individual schedule-run
                                      records
  -----------------------------------------------------------------------

### 14.1 Conceptual ER diagram

``` mermaid
erDiagram
    JOBS ||--o{ JOB_ATTEMPTS : has
    JOBS ||--o{ JOB_EVENTS : records
    JOBS ||--o{ OUTBOX_EVENTS : produces
    JOBS ||--o{ JOB_EFFECTS : tracks
    WORKERS ||--o{ JOB_ATTEMPTS : executes
    RECURRING_SCHEDULES ||--o{ RECURRING_SCHEDULE_RUNS : produces
    JOBS o|--o{ RECURRING_SCHEDULE_RUNS : creates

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
        varchar idempotency_key
    }

    WORKERS {
        uuid worker_id PK
        varchar status
    }

    JOB_ATTEMPTS {
        uuid attempt_id PK
        uuid job_id FK
        uuid worker_id FK
        varchar status
    }

    JOB_EVENTS {
        uuid event_id PK
        uuid job_id FK
    }

    OUTBOX_EVENTS {
        uuid event_id PK
        uuid job_id FK
    }

    JOB_EFFECTS {
        uuid effect_id PK
        uuid job_id FK
        varchar effect_key
    }

    RECURRING_SCHEDULES {
        uuid schedule_id PK
        varchar schedule_name
        varchar cron_expression
        varchar timezone
        varchar status
        timestamptz next_run_at
    }

    RECURRING_SCHEDULE_RUNS {
        uuid run_id PK
        uuid schedule_id FK
        uuid job_id FK
    }
```

This is a conceptual relationship diagram, not a substitute for the
exact SQL migrations. Confirm actual column types, nullability,
foreign-key actions, and all indexes in `packages/database/migrations`.

### 14.2 Important constraints and database techniques

-   Job priority is constrained to the range `0`--`10`.
-   `job_effects` has a unique constraint on `(job_id, effect_key)`.
-   Idempotency is enforced through the database-backed job creation
    logic.
-   `FOR UPDATE SKIP LOCKED` is used for concurrent outbox/schedule
    claiming.
-   Transactions protect operations that must succeed or fail together.

------------------------------------------------------------------------

## 15. Reliability Model and Delivery Guarantees

TaskFlow uses several mechanisms because no single mechanism solves
every failure mode.

  -----------------------------------------------------------------------
  Failure or risk                     Mechanism
  ----------------------------------- -----------------------------------
  API commits a job but cannot        Transactional Outbox
  publish to broker                   

  Broker is temporarily unavailable   Dispatcher reconnect/retry behavior

  Message is delivered more than once Idempotent processing and effect
                                      protection

  Job handler fails                   Application-level attempts and
                                      retry policy

  Infrastructure message handling     Messaging retry and dead-letter
  fails                               routing

  Worker process crashes              Heartbeat monitoring and
                                      lease-based recovery

  Recurring schedule processing       Transactional processing and row
  overlaps                            locking

  Concurrent dispatchers claim the    `FOR UPDATE SKIP LOCKED`
  same event                          
  -----------------------------------------------------------------------

### 15.1 At-least-once, not exactly-once

TaskFlow should be explained as an at-least-once processing design with
idempotency protections.

It is not accurate to claim that arbitrary external side effects are
guaranteed to happen exactly once. For example, a worker could
successfully call an external email provider and then crash before
recording completion. A retry could call the provider again unless the
provider operation or handler is idempotent.

### 15.2 Fault tolerance is layered

-   PostgreSQL preserves durable state.
-   The outbox preserves the intent to publish.
-   RabbitMQ transports messages.
-   Workers execute jobs.
-   Heartbeats and leases detect abandoned work.
-   Attempts, retries, and dead-letter handling address failures at
    different layers.

------------------------------------------------------------------------

## 16. Configuration and Local Development

The recorded local infrastructure uses: - PostgreSQL container
`taskflow-postgres`. - RabbitMQ container `taskflow-rabbitmq`. -
PostgreSQL host port `5433`. - RabbitMQ AMQP port `5672`. - RabbitMQ
management port `15672`. - API local address `http://127.0.0.1:3000`.

Environment variables are used for service configuration. Do not commit
real secrets. Use the repository's example environment file and current
configuration schemas to identify the exact variable names.

Typical local workflow:

1.  Install dependencies from the repository root.
2.  Configure environment variables using the project's example
    configuration.
3.  Start PostgreSQL and RabbitMQ through Docker Compose.
4.  Run database migrations using the database workspace scripts.
5.  Start the API, dispatcher, scheduler, and worker processes.
6.  Submit a test job through the API.
7.  Inspect job state and attempts through the API/database.
8.  Run the automated test suite.

Exact commands can change with package scripts; use `npm run` and
inspect the root and workspace `package.json` files for the current
commands.

------------------------------------------------------------------------

## 17. Testing and Verification

The project has been verified through builds, static checks, unit tests,
and integration scenarios.

Recorded passing checks include:

``` bash
npm run build
npm run typecheck
npm test
npm run lint
npm run format:check
```

Recorded integration coverage includes: - Retry and priority pipeline. -
Delayed scheduling. - Recurring schedule processing. - Duplicate job
execution handling. - Duplicate message acknowledgment behavior. -
Worker crash and lease recovery. - Cancellation and recovery. - Retry
exhaustion/dead-state behavior. - Transaction rollback and
commit-failure behavior. - Outbox publication and priority ordering.

### 17.1 What the tests demonstrate

The tests provide evidence that important workflows behave as expected
under the tested conditions. They do not prove that every possible
production failure, load level, network partition, or external-provider
behavior has been covered.

When presenting the project, describe the actual scenarios tested rather
than claiming universal reliability or production-scale validation.

------------------------------------------------------------------------

## 18. Design Decisions and Trade-offs

### PostgreSQL as the source of truth

**Reason:** Job state, attempts, schedules, and publication intent need
durable, queryable storage and transactional consistency.

**Trade-off:** The database is a critical dependency and must be
operated, backed up, and monitored appropriately.

### RabbitMQ for message transport

**Reason:** It decouples job submission from execution and supports
asynchronous delivery, routing, retries, and priorities.

**Trade-off:** Message delivery is not the same as business-state
correctness. Consumers must tolerate redelivery and coordinate state
changes with the database.

### Separate dispatcher and worker processes

**Reason:** Publishing and executing jobs are different responsibilities
and can scale independently.

**Trade-off:** More services mean more configuration, deployment,
observability, and failure coordination.

### Transactional Outbox

**Reason:** It avoids relying on an unsafe dual write between PostgreSQL
and RabbitMQ.

**Trade-off:** It introduces an outbox table, polling/claiming logic,
cleanup/retention concerns, and duplicate-publication handling.

### Leases and heartbeats

**Reason:** A worker can disappear without completing a job. Liveness
and lease expiry allow abandoned work to be recovered.

**Trade-off:** Lease duration and renewal intervals require careful
tuning. A slow or paused worker can be mistaken for a failed worker if
the design is not careful, so handlers still need idempotency.

### At-least-once processing

**Reason:** Retrying and recovering work is generally safer than
silently losing it.

**Trade-off:** Duplicate delivery is possible, so side effects must be
protected.

------------------------------------------------------------------------

## 19. Known Boundaries and Future Improvements

The documented implementation demonstrates core background-processing
and reliability patterns. The following are potential future engineering
improvements, not claims that they are already implemented:

-   Production-grade metrics and dashboards.
-   Distributed tracing and structured correlation IDs across all
    services.
-   Load and soak testing with documented throughput/latency results.
-   More extensive security hardening, authentication, and
    authorization.
-   Operational alerting and runbooks.
-   Retention and cleanup policies for old events, attempts, and outbox
    records.
-   Deployment automation and production infrastructure configuration.
-   More handler examples and a plugin/handler registration strategy.
-   Explicit operational handling for poison jobs and manual dead-letter
    replay.
-   Horizontal scaling tests under multiple API, dispatcher, scheduler,
    and worker instances.


------------------------------------------------------------------------

## 20. Source of Truth and Documentation Maintenance

This document is a consolidated project guide based on the
implementation details recorded during development. It is intended for
learning and project explanation.

For exact implementation truth, the current source code and SQL
migrations take precedence. In particular, verify: - Exact route paths,
schemas, and response payloads in `apps/api`. - Exact environment
variable names in each app's configuration. - Exact database columns and
constraints in `packages/database/migrations`. - Exact RabbitMQ
exchange, queue, binding, and retry declarations in
`packages/messaging`. - Exact scheduler and worker timing defaults in
their configuration modules. - Exact test names and commands in
workspace `package.json` files.

Update this document whenever the implementation changes so that the
explanation remains consistent with the code.
