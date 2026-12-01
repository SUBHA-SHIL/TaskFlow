
import {
  checkDatabaseConnection,
  closeDatabaseConnection,
} from '@taskflow/database';

import {
  startRecurringScheduleScheduler,
  stopRecurringScheduleScheduler,
} from './features/recurring-schedules/recurring-schedule.scheduler.js';

let isShuttingDown = false;

async function main(): Promise<void> {
  try {
    console.log('TaskFlow scheduler starting...');

    await checkDatabaseConnection();

    console.log('Database connection established.');

    if (isShuttingDown) {
      return;
    }

    await startRecurringScheduleScheduler();
  } finally {
    console.log('Shutting down scheduler...');

    await closeDatabaseConnection();

    console.log('Scheduler stopped.');
  }
}

function shutdown(signal: string): void {
  console.log(`Received ${signal}.`);

  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;
  stopRecurringScheduleScheduler();
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

main().catch((error: unknown) => {
  console.error('Scheduler startup failed:', error);
  process.exitCode = 1;
});
