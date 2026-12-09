
export type JobStatus =
  | 'pending'
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'retry_scheduled'
  | 'dead'
  | 'cancelled'
  | 'scheduled';

export interface Job {
  id: string;
  jobType: string;
  status: JobStatus;
  priority: number;
  attempts: number;
  maxAttempts: number;
  createdAt: string;
  runAt?: string;
  payload?: Record<string, unknown>;
  idempotencyKey?: string;
}

export const initialJobs: Job[] = [
  {
    id: 'job_a81f2c',
    jobType: 'send_email',
    status: 'completed',
    priority: 7,
    attempts: 1,
    maxAttempts: 3,
    createdAt: '2026-12-09T13:45:00Z',
  },
  {
    id: 'job_b92e3d',
    jobType: 'generate_report',
    status: 'running',
    priority: 5,
    attempts: 1,
    maxAttempts: 3,
    createdAt: '2026-12-09T13:43:00Z',
  },
  {
    id: 'job_c13f4a',
    jobType: 'process_payment',
    status: 'queued',
    priority: 9,
    attempts: 0,
    maxAttempts: 5,
    createdAt: '2026-12-09T13:40:00Z',
  },
  {
    id: 'job_d24a5b',
    jobType: 'sync_customers',
    status: 'failed',
    priority: 3,
    attempts: 3,
    maxAttempts: 3,
    createdAt: '2026-12-09T13:35:00Z',
  },
  {
    id: 'job_e35b6c',
    jobType: 'send_email',
    status: 'retry_scheduled',
    priority: 6,
    attempts: 2,
    maxAttempts: 5,
    createdAt: '2026-12-09T13:30:00Z',
  },
  {
    id: 'job_f46c7d',
    jobType: 'generate_invoice',
    status: 'pending',
    priority: 4,
    attempts: 0,
    maxAttempts: 3,
    createdAt: '2026-12-09T13:25:00Z',
  },
  {
    id: 'job_g57d8e',
    jobType: 'cleanup_records',
    status: 'scheduled',
    priority: 2,
    attempts: 0,
    maxAttempts: 3,
    createdAt: '2026-12-09T13:20:00Z',
    runAt: '2026-12-09T15:00:00Z',
  },
  {
    id: 'job_h68e9f',
    jobType: 'send_email',
    status: 'cancelled',
    priority: 5,
    attempts: 1,
    maxAttempts: 3,
    createdAt: '2026-12-09T13:15:00Z',
  },
  {
    id: 'job_i79f0a',
    jobType: 'process_payment',
    status: 'dead',
    priority: 8,
    attempts: 5,
    maxAttempts: 5,
    createdAt: '2026-12-09T13:10:00Z',
  },
  {
    id: 'job_j80a1b',
    jobType: 'sync_customers',
    status: 'completed',
    priority: 1,
    attempts: 2,
    maxAttempts: 3,
    createdAt: '2026-12-09T13:05:00Z',
  },
];

export const jobStatuses: JobStatus[] = [
  'pending',
  'queued',
  'running',
  'completed',
  'failed',
  'retry_scheduled',
  'dead',
  'cancelled',
  'scheduled',
];
