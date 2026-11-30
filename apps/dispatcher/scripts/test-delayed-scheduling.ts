
import { randomUUID } from 'node:crypto';

import { pool } from '@taskflow/database';

import {
  createRabbitMQChannel,
  createRabbitMQConfirmChannel,
  createRabbitMQConnection,
  TASK_QUEUE,
} from '@taskflow/messaging';

import { publishPendingOutboxEvents } from '../src/features/outbox-publisher/outbox.service.js';

const TEST_DELAY_MS = 10_000;

const jobId = randomUUID();
const dispatcherId = `delayed-scheduling-test-${randomUUID()}`;
const jobType = 'delayed_scheduling_test';

const username = process.env.RABBITMQ_USER;
const password = process.env.RABBITMQ_PASSWORD;

if (!username || !password) {
  throw new Error('RabbitMQ credentials are missing.');
}

const rabbitMQUrl =
  `amqp://${encodeURIComponent(username)}:` +
  `${encodeURIComponent(password)}@127.0.0.1:5672`;

let connection:
  | Awaited<ReturnType<typeof createRabbitMQConnection>>
  | undefined;

let consumerChannel:
  | Awaited<ReturnType<typeof createRabbitMQChannel>>
  | undefined;

let publisherChannel:
  | Awaited<ReturnType<typeof createRabbitMQConfirmChannel>>
  | undefined;

let inserted = false;
let messageConsumed = false;

function assert(
  condition: boolean,
  message: string,
): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function main(): Promise<void> {
  try {
    console.log('Connecting to RabbitMQ...');

    connection = await createRabbitMQConnection(rabbitMQUrl);
    consumerChannel = await createRabbitMQChannel(connection);
    publisherChannel = await createRabbitMQConfirmChannel(connection);

    const queueState = await consumerChannel.checkQueue(TASK_QUEUE);

    assert(
      queueState.messageCount === 0,
      `Expected an empty queue, found ${queueState.messageCount} messages.`,
    );

    assert(
      queueState.consumerCount === 0,
      `Expected zero consumers, found ${queueState.consumerCount}.`,
    );

    const pendingEvents = await pool.query<{ count: number }>(
      `
      SELECT COUNT(*)::int AS count
      FROM outbox_events
      WHERE status IN ('pending', 'processing')
      `,
    );

    assert(
      pendingEvents.rows[0]!.count === 0,
      'Existing pending or processing outbox events detected. Aborting test.',
    );

    const scheduledAt = new Date(Date.now() + TEST_DELAY_MS);

    console.log('Creating a delayed job...');
    console.log('Scheduled execution time:', scheduledAt.toISOString());

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      await client.query(
        `
        INSERT INTO jobs (
          job_id,
          job_type,
          payload,
          status,
          priority,
          run_at,
          requested_run_at
        )
        VALUES ($1, $2, $3::jsonb, 'pending', 5, $4, $4)
        `,
        [
          jobId,
          jobType,
          JSON.stringify({ test: true }),
          scheduledAt.toISOString(),
        ],
      );

      await client.query(
        `
        INSERT INTO outbox_events (
          aggregate_type,
          aggregate_id,
          event_type,
          payload,
          available_at
        )
        VALUES ('job', $1, 'job.created', $2::jsonb, $3)
        `,
        [
          jobId,
          JSON.stringify({ jobId }),
          scheduledAt.toISOString(),
        ],
      );

      await client.query('COMMIT');
      inserted = true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    console.log('Checking dispatcher before scheduled time...');

    const earlyPublishedCount = await publishPendingOutboxEvents(
      publisherChannel,
      dispatcherId,
      1,
    );

    assert(
      earlyPublishedCount === 0,
      `Dispatcher published ${earlyPublishedCount} event(s) before scheduled time.`,
    );

    const earlyStatus = await pool.query<{ status: string }>(
      `
      SELECT status
      FROM outbox_events
      WHERE aggregate_id = $1
      `,
      [jobId],
    );

    assert(
      earlyStatus.rows[0]?.status === 'pending',
      `Expected pending status before scheduled time, received ${earlyStatus.rows[0]?.status}.`,
    );

    const earlyQueueState = await consumerChannel.checkQueue(TASK_QUEUE);

    assert(
      earlyQueueState.messageCount === 0,
      'A message reached RabbitMQ before the scheduled time.',
    );

    console.log('PASS: Job was not published early.');

    const remainingDelay =
      scheduledAt.getTime() - Date.now() + 1_500;

    if (remainingDelay > 0) {
      console.log(
        `Waiting ${remainingDelay} ms for the scheduled time...`,
      );
      await sleep(remainingDelay);
    }

    console.log('Checking dispatcher after scheduled time...');

    const publishedCount = await publishPendingOutboxEvents(
      publisherChannel,
      dispatcherId,
      1,
    );

    assert(
      publishedCount === 1,
      `Expected one published event, received ${publishedCount}.`,
    );

    const publishedStatus = await pool.query<{ status: string }>(
      `
      SELECT status
      FROM outbox_events
      WHERE aggregate_id = $1
      `,
      [jobId],
    );

    assert(
      publishedStatus.rows[0]?.status === 'published',
      'Outbox event was not marked as published.',
    );

    const queueAfterPublish = await consumerChannel.checkQueue(TASK_QUEUE);

    assert(
      queueAfterPublish.messageCount === 1,
      `Expected one RabbitMQ message, found ${queueAfterPublish.messageCount}.`,
    );

    const message = await consumerChannel.get(TASK_QUEUE, {
      noAck: false,
    });

    assert(message !== false, 'Expected the delayed job message.');

    const parsed = JSON.parse(message.content.toString()) as {
      jobId?: string;
      jobType?: string;
      priority?: number;
    };

    assert(parsed.jobId === jobId, 'Received an unexpected job ID.');
    assert(parsed.jobType === jobType, 'Received an unexpected job type.');
    assert(parsed.priority === 5, 'Received an unexpected priority.');

    consumerChannel.ack(message);
    messageConsumed = true;

    console.log('PASS: Job was published after its scheduled time.');
    console.log('PASS: RabbitMQ received the expected job message.');
    console.log('Delayed scheduling integration test PASSED.');
  } finally {
    if (consumerChannel && !messageConsumed) {
      try {
        const message = await consumerChannel.get(TASK_QUEUE, {
          noAck: false,
        });

        if (message) {
          const parsed = JSON.parse(message.content.toString()) as {
            jobId?: string;
          };

          if (parsed.jobId === jobId) {
            consumerChannel.ack(message);
          } else {
            consumerChannel.nack(message, false, true);
          }
        }
      } catch (error) {
        console.error('Message cleanup failed:', error);
      }
    }

    if (publisherChannel) {
      await publisherChannel.close().catch(console.error);
    }

    if (consumerChannel) {
      await consumerChannel.close().catch(console.error);
    }

    if (connection) {
      await connection.close().catch(console.error);
    }

    if (inserted) {
      try {
        await pool.query(
          `
          DELETE FROM outbox_events
          WHERE aggregate_type = 'job'
            AND aggregate_id = $1
          `,
          [jobId],
        );

        await pool.query(
          `DELETE FROM jobs WHERE job_id = $1`,
          [jobId],
        );

        console.log('Temporary test records cleaned up.');
      } catch (error) {
        console.error('Database cleanup failed:', error);
      }
    }

    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error('Delayed scheduling integration test FAILED:', error);
  process.exitCode = 1;
});
