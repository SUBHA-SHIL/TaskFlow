import assert from 'node:assert/strict';

import { closeDatabaseConnection } from '@taskflow/database';

import { buildApp } from '../src/app.js';

const app = buildApp();

const testSchedule = {
  scheduleName: 'API Integration Test Schedule',
  jobType: 'send_email',
  payload: {
    recipient: 'test@example.com',
  },
  priority: 5,
  maxAttempts: 3,
  cronExpression: '0 9 * * *',
  timezone: 'Asia/Kolkata',
  startsAt: '2099-01-01T00:00:00.000Z',
};

let scheduleId: string | undefined;

async function main(): Promise<void> {
  try {
    await app.ready();

    console.log('Testing recurring schedule API...');

    // 1. Create a recurring schedule.
    const createResponse = await app.inject({
      method: 'POST',
      url: '/recurring-schedules',
      payload: testSchedule,
    });

    assert.equal(createResponse.statusCode, 201);

    const created = createResponse.json<{
      data: { scheduleId: string; status: string };
    }>();

    scheduleId = created.data.scheduleId;

    assert.equal(created.data.status, 'active');

    console.log('PASS: Schedule creation.');

    // 2. Retrieve the schedule.
    const getResponse = await app.inject({
      method: 'GET',
      url: `/recurring-schedules/${scheduleId}`,
    });

    assert.equal(getResponse.statusCode, 200);

    const retrieved = getResponse.json<{
      data: { scheduleId: string; jobType: string };
    }>();

    assert.equal(retrieved.data.scheduleId, scheduleId);
    assert.equal(retrieved.data.jobType, 'send_email');

    console.log('PASS: Schedule retrieval.');

    // 3. List schedules with status filtering.
    const listResponse = await app.inject({
      method: 'GET',
      url: '/recurring-schedules?page=1&limit=10&status=active',
    });

    assert.equal(listResponse.statusCode, 200);

    const listed = listResponse.json<{
      data: Array<{ scheduleId: string }>;
      pagination: { page: number; limit: number };
    }>();

    assert.ok(listed.data.some((item) => item.scheduleId === scheduleId));
    assert.equal(listed.pagination.page, 1);
    assert.equal(listed.pagination.limit, 10);

    console.log('PASS: Schedule listing and pagination.');

    // 4. Retrieve execution history.
    const runsResponse = await app.inject({
      method: 'GET',
      url: `/recurring-schedules/${scheduleId}/runs`,
    });

    assert.equal(runsResponse.statusCode, 200);

    const runs = runsResponse.json<{
      data: unknown[];
      pagination: { totalItems: number };
    }>();

    assert.equal(runs.data.length, 0);
    assert.equal(runs.pagination.totalItems, 0);

    console.log('PASS: Empty execution history.');

    // 5. Pause the schedule.
    const pauseResponse = await app.inject({
      method: 'POST',
      url: `/recurring-schedules/${scheduleId}/pause`,
    });

    assert.equal(pauseResponse.statusCode, 200);
    assert.equal(pauseResponse.json<{ data: { status: string } }>().data.status, 'paused');

    console.log('PASS: Schedule pause.');

    // 6. Resume the schedule.
    const resumeResponse = await app.inject({
      method: 'POST',
      url: `/recurring-schedules/${scheduleId}/resume`,
    });

    assert.equal(resumeResponse.statusCode, 200);
    assert.equal(resumeResponse.json<{ data: { status: string } }>().data.status, 'active');

    console.log('PASS: Schedule resume.');

    // 7. Cancel the schedule.
    const cancelResponse = await app.inject({
      method: 'DELETE',
      url: `/recurring-schedules/${scheduleId}`,
    });

    assert.equal(cancelResponse.statusCode, 200);
    assert.equal(cancelResponse.json<{ data: { status: string } }>().data.status, 'cancelled');

    console.log('PASS: Schedule cancellation.');

    // 8. Confirm cancelled schedules can be filtered.
    const cancelledResponse = await app.inject({
      method: 'GET',
      url: '/recurring-schedules?status=cancelled',
    });

    assert.equal(cancelledResponse.statusCode, 200);

    const cancelled = cancelledResponse.json<{
      data: Array<{ scheduleId: string; status: string }>;
    }>();

    assert.ok(
      cancelled.data.some((item) => item.scheduleId === scheduleId && item.status === 'cancelled')
    );

    console.log('PASS: Cancelled schedule filtering.');

    // 9. Verify invalid schedule ID handling.
    const invalidIdResponse = await app.inject({
      method: 'GET',
      url: '/recurring-schedules/not-a-uuid',
    });

    assert.equal(invalidIdResponse.statusCode, 400);

    console.log('PASS: Invalid schedule ID validation.');

    // 10. Verify invalid cron expression handling.
    const invalidCronResponse = await app.inject({
      method: 'POST',
      url: '/recurring-schedules',
      payload: {
        ...testSchedule,
        cronExpression: 'invalid',
      },
    });

    assert.equal(invalidCronResponse.statusCode, 400);

    console.log('PASS: Invalid cron expression validation.');

    // 11. Verify missing schedule handling.
    const missingResponse = await app.inject({
      method: 'GET',
      url: '/recurring-schedules/00000000-0000-4000-8000-000000000000',
    });

    assert.equal(missingResponse.statusCode, 404);

    console.log('PASS: Missing schedule handling.');

    console.log('Recurring schedule API integration test PASSED.');
  } finally {
    await app.close();

    if (scheduleId) {
      // Delete the temporary test schedule.
      const { pool } = await import('@taskflow/database');

      await pool.query('DELETE FROM recurring_schedules WHERE schedule_id = $1', [scheduleId]);

      console.log('Temporary test schedule cleaned up.');
    }

    await closeDatabaseConnection();
  }
}

main().catch((error: unknown) => {
  console.error('Recurring schedule API integration test FAILED:', error);
  process.exitCode = 1;
});
