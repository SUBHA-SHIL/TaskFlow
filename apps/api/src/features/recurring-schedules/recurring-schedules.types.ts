export type RecurringScheduleStatus = 'active' | 'paused' | 'completed' | 'cancelled';

export interface RecurringScheduleResponse {
  scheduleId: string;
  scheduleName: string;
  jobType: string;
  payload: Record<string, unknown>;
  priority: number;
  maxAttempts: number;
  cronExpression: string;
  timezone: string;
  startsAt: string;
  endsAt: string | null;
  nextRunAt: string;
  lastRunAt: string | null;
  status: RecurringScheduleStatus;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringScheduleRunResponse {
  runId: string;
  scheduleId: string;
  scheduledFor: string;
  jobId: string;
  createdAt: string;
}

export interface ListRecurringSchedulesResponse {
  schedules: RecurringScheduleResponse[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export interface ListRecurringScheduleRunsResponse {
  runs: RecurringScheduleRunResponse[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}
