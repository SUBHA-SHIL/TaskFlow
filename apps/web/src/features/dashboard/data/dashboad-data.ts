
export type JobStatus =
  | 'completed'
  | 'running'
  | 'pending'
  | 'failed'
  | 'retry_scheduled';

export interface RecentJob {
  id: string;
  name: string;
  jobType: string;
  status: JobStatus;
  priority: number;
  createdAt: string;
}

export interface Worker {
  id: string;
  name: string;
  status: 'active' | 'idle' | 'offline';
  activeJobs: number;
  concurrency: number;
}

export const weeklyActivity = [
  { day: 'Mon', completed: 420, failed: 18 },
  { day: 'Tue', completed: 580, failed: 24 },
  { day: 'Wed', completed: 490, failed: 15 },
  { day: 'Thu', completed: 690, failed: 31 },
  { day: 'Fri', completed: 610, failed: 22 },
  { day: 'Sat', completed: 350, failed: 12 },
  { day: 'Sun', completed: 460, failed: 17 },
];

export const monthlyActivity = [
  { day: 'Week 1', completed: 2800, failed: 110 },
  { day: 'Week 2', completed: 3400, failed: 145 },
  { day: 'Week 3', completed: 3100, failed: 125 },
  { day: 'Week 4', completed: 3900, failed: 160 },
];

export const recentJobs: RecentJob[] = [
  {
    id: 'job_a81f2c',
    name: 'Send welcome email',
    jobType: 'send_email',
    status: 'completed',
    priority: 7,
    createdAt: '2 min ago',
  },
  {
    id: 'job_b92e3d',
    name: 'Generate monthly report',
    jobType: 'generate_report',
    status: 'running',
    priority: 5,
    createdAt: '4 min ago',
  },
  {
    id: 'job_c13f4a',
    name: 'Process payment',
    jobType: 'process_payment',
    status: 'pending',
    priority: 9,
    createdAt: '7 min ago',
  },
  {
    id: 'job_d24a5b',
    name: 'Sync customer records',
    jobType: 'sync_customers',
    status: 'failed',
    priority: 3,
    createdAt: '12 min ago',
  },
  {
    id: 'job_e35b6c',
    name: 'Send order confirmation',
    jobType: 'send_email',
    status: 'retry_scheduled',
    priority: 6,
    createdAt: '15 min ago',
  },
];

export const workers: Worker[] = [
  {
    id: 'worker-01',
    name: 'worker-SUBHA-01',
    status: 'active',
    activeJobs: 4,
    concurrency: 5,
  },
  {
    id: 'worker-02',
    name: 'worker-SUBHA-02',
    status: 'active',
    activeJobs: 3,
    concurrency: 5,
  },
  {
    id: 'worker-03',
    name: 'worker-SUBHA-03',
    status: 'idle',
    activeJobs: 0,
    concurrency: 5,
  },
];
