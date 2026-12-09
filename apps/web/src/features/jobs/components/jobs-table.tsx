
import {
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  RotateCcw,
  XCircle,
} from 'lucide-react';

import type { Job, JobStatus } from '../data/jobs-data';

const statusStyles: Record<JobStatus, string> = {
  pending: 'bg-amber-50 text-amber-700',
  queued: 'bg-slate-100 text-slate-700',
  running: 'bg-blue-50 text-blue-700',
  completed: 'bg-green-50 text-green-700',
  failed: 'bg-red-50 text-red-700',
  retry_scheduled: 'bg-purple-50 text-purple-700',
  dead: 'bg-red-100 text-red-800',
  cancelled: 'bg-slate-100 text-slate-600',
  scheduled: 'bg-indigo-50 text-indigo-700',
};

const statusLabels: Record<JobStatus, string> = {
  pending: 'Pending',
  queued: 'Queued',
  running: 'Running',
  completed: 'Completed',
  failed: 'Failed',
  retry_scheduled: 'Retry scheduled',
  dead: 'Dead',
  cancelled: 'Cancelled',
  scheduled: 'Scheduled',
};

interface JobsTableProps {
  jobs: Job[];
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onRetry: (jobId: string) => void;
  onCancel: (jobId: string) => void;
}

export function JobsTable({
  jobs,
  page,
  totalPages,
  onPageChange,
  onRetry,
  onCancel,
}: JobsTableProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-white shadow-sm shadow-slate-100/50">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[850px] text-left text-sm">
          <thead className="border-b border-border bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3 font-medium">Job</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Priority</th>
              <th className="px-5 py-3 font-medium">Attempts</th>
              <th className="px-5 py-3 font-medium">Created</th>
              <th className="px-5 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-border">
            {jobs.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-5 py-12 text-center text-muted-foreground"
                >
                  No jobs found. Try changing your search or filters.
                </td>
              </tr>
            ) : (
              jobs.map((job) => (
                <tr
                  key={job.id}
                  className="transition-colors hover:bg-slate-50/70"
                >
                  <td className="px-5 py-4">
                    <p className="font-medium text-slate-800">
                      {job.jobType}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                      {job.id}
                    </p>
                  </td>

                  <td className="px-5 py-4">
                    <span
                      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[job.status]}`}
                    >
                      {statusLabels[job.status]}
                    </span>
                  </td>

                  <td className="px-5 py-4">
                    <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-md bg-slate-100 px-2 text-xs font-semibold text-slate-700">
                      {job.priority}
                    </span>
                  </td>

                  <td className="px-5 py-4 text-slate-600">
                    {job.attempts} / {job.maxAttempts}
                  </td>

                  <td className="px-5 py-4 text-slate-600">
                    {new Date(job.createdAt).toLocaleString()}
                  </td>

                  <td className="px-5 py-4">
                    <div className="flex items-center justify-end gap-1">
                      {(job.status === 'failed' ||
                        job.status === 'dead') && (
                        <button
                          type="button"
                          title="Retry job"
                          aria-label={`Retry ${job.id}`}
                          onClick={() => onRetry(job.id)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-primary"
                        >
                          <RotateCcw size={17} />
                        </button>
                      )}

                      {[
                        'pending',
                        'queued',
                        'running',
                        'scheduled',
                        'retry_scheduled',
                      ].includes(job.status) && (
                        <button
                          type="button"
                          title="Cancel job"
                          aria-label={`Cancel ${job.id}`}
                          onClick={() => onCancel(job.id)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <XCircle size={17} />
                        </button>
                      )}

                      <button
                        type="button"
                        title="More actions"
                        aria-label={`More actions for ${job.id}`}
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                      >
                        <MoreHorizontal size={17} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-3 border-t border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          Showing {jobs.length} jobs on page {page} of {totalPages}
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft size={15} />
            Previous
          </button>

          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
