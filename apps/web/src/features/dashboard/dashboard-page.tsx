
import { useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  MoreHorizontal,
  Server,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  monthlyActivity,
  recentJobs,
  weeklyActivity,
  workers,
  type JobStatus,
} from './data/dashboad-data';

const metrics = [
  {
    label: 'Total Jobs',
    value: '12,840',
    change: '+12.5%',
    trend: 'up',
    description: 'Compared to last month',
    icon: Activity,
    iconClass: 'bg-blue-50 text-blue-600',
  },
  {
    label: 'Completed Jobs',
    value: '11,920',
    change: '+8.2%',
    trend: 'up',
    description: '92.8% completion rate',
    icon: CheckCircle2,
    iconClass: 'bg-green-50 text-green-600',
  },
  {
    label: 'Pending Jobs',
    value: '684',
    change: '+2.4%',
    trend: 'down',
    description: 'Currently waiting in queue',
    icon: Clock3,
    iconClass: 'bg-amber-50 text-amber-600',
  },
  {
    label: 'Failed Jobs',
    value: '236',
    change: '-4.1%',
    trend: 'up',
    description: 'Compared to last month',
    icon: XCircle,
    iconClass: 'bg-red-50 text-red-600',
  },
] as const;

const statusStyles: Record<JobStatus, string> = {
  completed: 'bg-green-50 text-green-700',
  running: 'bg-blue-50 text-blue-700',
  pending: 'bg-amber-50 text-amber-700',
  failed: 'bg-red-50 text-red-700',
  retry_scheduled: 'bg-purple-50 text-purple-700',
};

const statusLabels: Record<JobStatus, string> = {
  completed: 'Completed',
  running: 'Running',
  pending: 'Pending',
  failed: 'Failed',
  retry_scheduled: 'Retry scheduled',
};

function DashboardPage() {
  const [timeRange, setTimeRange] = useState('7');

  const activityData =
    timeRange === '30' ? monthlyActivity : weeklyActivity;

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Dashboard</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Monitor your background jobs and system activity.
          </p>
        </div>

        <span className="w-fit rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
          Demo data · Not connected to backend
        </span>
      </section>

      {/* Metric cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => {
          const Icon = metric.icon;
          const TrendIcon =
            metric.trend === 'up' ? ArrowUpRight : ArrowDownRight;

          return (
            <article
              key={metric.label}
              className="rounded-xl border border-border bg-white p-5 shadow-sm shadow-slate-100/50"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-muted-foreground">
                  {metric.label}
                </p>
                <div className={`rounded-lg p-2 ${metric.iconClass}`}>
                  <Icon size={19} />
                </div>
              </div>

              <p className="mt-4 text-3xl font-bold tracking-tight">
                {metric.value}
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                <span
                  className={`inline-flex items-center font-semibold ${
                    metric.trend === 'up'
                      ? 'text-green-600'
                      : 'text-red-600'
                  }`}
                >
                  <TrendIcon size={14} />
                  {metric.change}
                </span>
                <span className="text-muted-foreground">
                  {metric.description}
                </span>
              </div>
            </article>
          );
        })}
      </section>

      {/* Activity chart and infrastructure */}
      <section className="grid gap-6 xl:grid-cols-3">
        <article className="rounded-xl border border-border bg-white p-5 shadow-sm shadow-slate-100/50 xl:col-span-2">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="font-semibold">Job activity</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Completed and failed job executions
              </p>
            </div>

            <select
              aria-label="Activity time range"
              value={timeRange}
              onChange={(event) => setTimeRange(event.target.value)}
              className="h-9 rounded-lg border border-border bg-white px-3 text-sm text-slate-700 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
            </select>
          </div>

          <div className="mt-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={activityData}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient
                    id="completedGradient"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop
                      offset="0%"
                      stopColor="#2563eb"
                      stopOpacity={0.2}
                    />
                    <stop
                      offset="95%"
                      stopColor="#2563eb"
                      stopOpacity={0}
                    />
                  </linearGradient>
                  <linearGradient
                    id="failedGradient"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop
                      offset="0%"
                      stopColor="#dc2626"
                      stopOpacity={0.15}
                    />
                    <stop
                      offset="95%"
                      stopColor="#dc2626"
                      stopOpacity={0}
                    />
                  </linearGradient>
                </defs>

                <CartesianGrid
                  stroke="#e2e8f0"
                  strokeDasharray="4 4"
                  vertical={false}
                />
                <XAxis
                  dataKey="day"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  dy={10}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="completed"
                  name="Completed"
                  stroke="#2563eb"
                  strokeWidth={2}
                  fill="url(#completedGradient)"
                />
                <Area
                  type="monotone"
                  dataKey="failed"
                  name="Failed"
                  stroke="#dc2626"
                  strokeWidth={2}
                  fill="url(#failedGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 flex items-center justify-center gap-5 text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-blue-600" />
              Completed
            </span>
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-red-600" />
              Failed
            </span>
          </div>
        </article>

        <article className="rounded-xl border border-border bg-white p-5 shadow-sm shadow-slate-100/50">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold">System overview</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Infrastructure health
              </p>
            </div>
            <Server className="text-muted-foreground" size={20} />
          </div>

          <div className="mt-6 space-y-5">
            {[
              'API Service',
              'Message Broker',
              'Worker Service',
              'Scheduler',
            ].map((service) => (
              <div
                key={service}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-sm text-slate-600">{service}</span>
                <span className="flex items-center gap-1.5 text-xs font-medium text-green-700">
                  <span className="h-2 w-2 rounded-full bg-green-500" />
                  Operational
                </span>
              </div>
            ))}
          </div>

          <div className="mt-7 rounded-lg bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-700">
              Overall system status
            </p>
            <p className="mt-1 text-sm font-semibold text-green-700">
              All systems operational
            </p>
          </div>
        </article>
      </section>

      {/* Recent jobs */}
      <section className="rounded-xl border border-border bg-white shadow-sm shadow-slate-100/50">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h3 className="font-semibold">Recent jobs</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Latest job activity across your system
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="More recent jobs options"
          >
            <MoreHorizontal size={20} />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Job</th>
                <th className="px-5 py-3 font-medium">Job type</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Priority</th>
                <th className="px-5 py-3 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {recentJobs.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4">
                    <p className="font-medium text-slate-800">{job.name}</p>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                      {job.id}
                    </p>
                  </td>
                  <td className="px-5 py-4 text-slate-600">
                    {job.jobType}
                  </td>
                  <td className="px-5 py-4">
                    <span
                      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[job.status]}`}
                    >
                      {statusLabels[job.status]}
                    </span>
                  </td>
                  <td className="px-5 py-4 font-medium text-slate-700">
                    {job.priority}
                  </td>
                  <td className="px-5 py-4 text-muted-foreground">
                    {job.createdAt}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Workers */}
      <section className="rounded-xl border border-border bg-white shadow-sm shadow-slate-100/50">
        <div className="border-b border-border px-5 py-4">
          <h3 className="font-semibold">Worker overview</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Registered workers and current job utilization
          </p>
        </div>

        <div className="grid gap-4 p-5 md:grid-cols-3">
          {workers.map((worker) => {
            const utilization =
              (worker.activeJobs / worker.concurrency) * 100;

            return (
              <article
                key={worker.id}
                className="rounded-lg border border-border p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold">
                    {worker.name}
                  </p>
                  <span
                    className={`rounded-full px-2 py-1 text-xs font-medium ${
                      worker.status === 'active'
                        ? 'bg-green-50 text-green-700'
                        : worker.status === 'idle'
                          ? 'bg-slate-100 text-slate-600'
                          : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {worker.status}
                  </span>
                </div>

                <p className="mt-4 text-2xl font-bold">
                  {worker.activeJobs}
                  <span className="ml-1 text-sm font-normal text-muted-foreground">
                    / {worker.concurrency} jobs
                  </span>
                </p>

                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${utilization}%` }}
                  />
                </div>

                <p className="mt-2 text-xs text-muted-foreground">
                  {Math.round(utilization)}% concurrency utilization
                </p>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export default DashboardPage;
