
import { CronExpressionParser } from 'cron-parser';

/**
 * Calculates the next occurrence of a five-field cron expression
 * in the supplied IANA timezone.
 */
export function getNextRunAt(
  cronExpression: string,
  timezone: string,
  fromDate: Date = new Date(),
): Date {
  if (Number.isNaN(fromDate.getTime())) {
    throw new Error('Invalid reference date');
  }

  const fields = cronExpression.trim().split(/\s+/);

  if (fields.length !== 5) {
    throw new Error('Cron expression must contain exactly five fields');
  }

  try {
    // Validate the IANA timezone before parsing the expression.
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
    });

    const interval = CronExpressionParser.parse(cronExpression, {
      currentDate: fromDate,
      tz: timezone,
    });

    return interval.next().toDate();
    } catch (error) {
    throw new Error('Invalid cron expression or timezone', {
      cause: error,
    });
  }
}
