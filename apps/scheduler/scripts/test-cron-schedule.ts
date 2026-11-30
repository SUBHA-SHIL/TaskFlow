import assert from 'node:assert/strict';
import { getNextRunAt } from '../src/features/cron/cron-schedule.js';

// Test 1: Daily at 09:00 Asia/Kolkata
const daily = getNextRunAt(
  '0 9 * * *',
  'Asia/Kolkata',
  new Date('2026-11-30T02:00:00.000Z'),
);

assert.equal(daily.toISOString(), '2026-11-30T03:30:00.000Z');

// Test 2: Weekly on Monday at 09:00 Asia/Kolkata
const weekly = getNextRunAt(
  '0 9 * * 1',
  'Asia/Kolkata',
  new Date('2026-11-29T10:00:00.000Z'),
);

assert.equal(weekly.toISOString(), '2026-11-30T03:30:00.000Z');

// Test 3: Invalid cron expression
assert.throws(
  () => getNextRunAt('invalid', 'Asia/Kolkata'),
  /Cron expression must contain exactly five fields/,
);

// Test 4: Invalid timezone
assert.throws(
  () => getNextRunAt('0 9 * * *', 'Invalid/Timezone'),
  /Invalid cron expression or timezone/,
);

console.log('Cron schedule tests passed.');