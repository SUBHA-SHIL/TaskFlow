
import { useMemo, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { CreateJobDialog } from './components/create-job-dialog';

import { JobsTable } from './components/jobs-table';
import {
    initialJobs,
    jobStatuses,
    type Job,
    type JobStatus,
} from './data/jobs-data';

const PAGE_SIZE = 6;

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

function JobsPage() {
    const [jobs, setJobs] = useState<Job[]>(initialJobs);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [page, setPage] = useState(1);

    const filteredJobs = useMemo(() => {
        const normalizedSearch = search.trim().toLowerCase();

        return jobs.filter((job) => {
            const matchesSearch =
                job.id.toLowerCase().includes(normalizedSearch) ||
                job.jobType.toLowerCase().includes(normalizedSearch);

            const matchesStatus =
                statusFilter === 'all' || job.status === statusFilter;

            return matchesSearch && matchesStatus;
        });
    }, [jobs, search, statusFilter]);

    const totalPages = Math.max(
        1,
        Math.ceil(filteredJobs.length / PAGE_SIZE),
    );

    const visibleJobs = filteredJobs.slice(
        (page - 1) * PAGE_SIZE,
        page * PAGE_SIZE,
    );

    function handleSearchChange(value: string) {
        setSearch(value);
        setPage(1);
    }

    function handleStatusChange(value: string) {
        setStatusFilter(value);
        setPage(1);
    }

    function handleRetry(jobId: string) {
        setJobs((currentJobs) =>
            currentJobs.map((job) =>
                job.id === jobId
                    ? { ...job, status: 'pending', attempts: 0 }
                    : job,
            ),
        );
    }

    function handleCancel(jobId: string) {
        setJobs((currentJobs) =>
            currentJobs.map((job) =>
                job.id === jobId ? { ...job, status: 'cancelled' } : job,
            ),
        );
    }
    function handleCreateJob(values: {
        jobType: string;
        payload: Record<string, unknown>;
        priority: number;
        maxAttempts: number;
        idempotencyKey?: string;
        runAt?: string;
    }) {
        const newJob: Job = {
            id: `job_${crypto.randomUUID().slice(0, 8)}`,
            jobType: values.jobType,
            payload: values.payload,
            priority: values.priority,
            maxAttempts: values.maxAttempts,
            attempts: 0,
            status:
                values.runAt && new Date(values.runAt).getTime() > Date.now()
                    ? 'scheduled'
                    : 'pending',
            createdAt: new Date().toISOString(),
            ...(values.idempotencyKey
                ? { idempotencyKey: values.idempotencyKey }
                : {}),
            ...(values.runAt ? { runAt: values.runAt } : {}),
        };

        setJobs((currentJobs) => [newJob, ...currentJobs]);
        setSearch('');
        setStatusFilter('all');
        setPage(1);
    }

    return (
        <div className="space-y-6">
            <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <h2 className="text-2xl font-bold tracking-tight">Jobs</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Manage, monitor, and control your background jobs.
                    </p>
                </div>

                <CreateJobDialog onCreate={handleCreateJob}/>
            </section>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    {
                        label: 'Total jobs',
                        value: jobs.length,
                        color: 'text-slate-900',
                    },
                    {
                        label: 'Running',
                        value: jobs.filter((job) => job.status === 'running').length,
                        color: 'text-blue-600',
                    },
                    {
                        label: 'Completed',
                        value: jobs.filter((job) => job.status === 'completed').length,
                        color: 'text-green-600',
                    },
                    {
                        label: 'Failed',
                        value: jobs.filter(
                            (job) => job.status === 'failed' || job.status === 'dead',
                        ).length,
                        color: 'text-red-600',
                    },
                ].map((metric) => (
                    <article
                        key={metric.label}
                        className="rounded-xl border border-border bg-white p-5 shadow-sm shadow-slate-100/50"
                    >
                        <p className="text-sm font-medium text-muted-foreground">
                            {metric.label}
                        </p>
                        <p className={`mt-3 text-2xl font-bold ${metric.color}`}>
                            {metric.value}
                        </p>
                    </article>
                ))}
            </section>

            <section className="rounded-xl border border-border bg-white p-4 shadow-sm shadow-slate-100/50">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="relative w-full lg:max-w-sm">
                        <Search
                            size={17}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                            type="search"
                            value={search}
                            onChange={(event) => handleSearchChange(event.target.value)}
                            placeholder="Search by job ID or type..."
                            className="h-10 w-full rounded-lg border border-border bg-white pl-9 pr-3 text-sm outline-none placeholder:text-slate-400 focus:border-primary focus:ring-2 focus:ring-primary/10"
                        />
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                        <div className="flex h-10 items-center gap-2 rounded-lg border border-border px-3">
                            <SlidersHorizontal size={16} className="text-slate-500" />
                            <span className="text-xs font-medium text-slate-600">
                                Status
                            </span>
                            <select
                                value={statusFilter}
                                onChange={(event) => handleStatusChange(event.target.value)}
                                className="max-w-40 bg-transparent text-sm outline-none"
                            >
                                <option value="all">All statuses</option>
                                {jobStatuses.map((status) => (
                                    <option key={status} value={status}>
                                        {statusLabels[status]}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                setStatusFilter('all');
                                setPage(1);
                            }}
                            className="h-10 rounded-lg border border-border px-3 text-sm font-medium text-slate-600 hover:bg-slate-50"
                        >
                            Clear filters
                        </button>
                    </div>
                </div>
            </section>

            <JobsTable
                jobs={visibleJobs}
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
                onRetry={handleRetry}
                onCancel={handleCancel}
            />
        </div>
    );
}

export default JobsPage;
