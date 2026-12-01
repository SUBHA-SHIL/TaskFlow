import { processDueScheduleOnce } from './recurring-schedule.repository.js';

const POLL_INTERVAL_MS = 1_000;
const MAX_OCCURRENCES_PER_CYCLE = 100;

let isRunning = false;
let isStopping = false;

/**
 * Processes due occurrences in bounded batches.
 *
 * Each occurrence has its own database transaction.
 * The batch limit prevents a large backlog from monopolizing
 * the Scheduler process indefinitely.
 */
async function processDueSchedules(): Promise<void> {
  for (let count = 0; count < MAX_OCCURRENCES_PER_CYCLE; count += 1) {
    if (isStopping) {
      return;
    }

    const processed = await processDueScheduleOnce();

    if (!processed) {
      return;
    }
  }
}

/**
 * Starts the recurring schedule polling loop.
 */
export async function startRecurringScheduleScheduler(): Promise<void> {
  if (isRunning) {
    return;
  }

  isRunning = true;

  console.info('Recurring schedule scheduler started');

  while (!isStopping) {
    try {
      await processDueSchedules();
    } catch (error) {
      console.error('Recurring schedule processing failed:', error);
    }

    if (isStopping) {
      break;
    }

    await new Promise<void>((resolve) => {
      setTimeout(resolve, POLL_INTERVAL_MS);
    });
  }

  isRunning = false;

  console.info('Recurring schedule scheduler stopped');
}

/**
 * Requests a graceful Scheduler shutdown.
 */
export function stopRecurringScheduleScheduler(): void {
  isStopping = true;
}
