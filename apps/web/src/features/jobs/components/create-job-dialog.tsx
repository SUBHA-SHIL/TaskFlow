
import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Plus } from 'lucide-react';
import type { z } from 'zod';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import {
  createJobSchema,
  type CreateJobFormValues,
} from '../schemas/create-job-schema';

interface CreateJobDialogProps {
  onCreate: (values: {
    jobType: string;
    payload: Record<string, unknown>;
    priority: number;
    maxAttempts: number;
    idempotencyKey?: string;
    runAt?: string;
  }) => void;
}

export function CreateJobDialog({ onCreate }: CreateJobDialogProps) {
  const [open, setOpen] = useState(false);

  const form = useForm<
    z.input<typeof createJobSchema>,
    unknown,
    CreateJobFormValues
  >({
    resolver: zodResolver(createJobSchema),
    defaultValues: {
      jobType: '',
      payload: '{\n  \n}',
      priority: 5,
      maxAttempts: 3,
      idempotencyKey: '',
      runAt: '',
    },
  });

  function handleSubmit(values: CreateJobFormValues) {
    const payload = JSON.parse(values.payload) as Record<string, unknown>;

    onCreate({
      jobType: values.jobType.trim(),
      payload,
      priority: values.priority,
      maxAttempts: values.maxAttempts,
      ...(values.idempotencyKey.trim()
        ? { idempotencyKey: values.idempotencyKey.trim() }
        : {}),
      ...(values.runAt
        ? { runAt: new Date(values.runAt).toISOString() }
        : {}),
    });

    form.reset();
    setOpen(false);
  }

  const errors = form.formState.errors;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <Plus className="size-4" />
        Create Job
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create a new job</DialogTitle>
          <DialogDescription>
            Configure a background job and its execution settings.
          </DialogDescription>
        </DialogHeader>

        <form
          id="create-job-form"
          onSubmit={form.handleSubmit(handleSubmit)}
          className="space-y-4"
        >
          <div className="space-y-2">
            <label htmlFor="jobType" className="text-sm font-medium">
              Job type
            </label>
            <Input
              id="jobType"
              placeholder="e.g. send_email"
              {...form.register('jobType')}
            />
            {errors.jobType?.message && (
              <p className="text-sm text-destructive">
                {errors.jobType.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="payload" className="text-sm font-medium">
              Payload (JSON)
            </label>
            <textarea
              id="payload"
              rows={5}
              className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder='{"email": "user@example.com"}'
              {...form.register('payload')}
            />
            {errors.payload?.message && (
              <p className="text-sm text-destructive">
                {errors.payload.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label htmlFor="priority" className="text-sm font-medium">
                Priority (0–10)
              </label>
              <Input
                id="priority"
                type="number"
                min={0}
                max={10}
                {...form.register('priority')}
              />
              {errors.priority?.message && (
                <p className="text-sm text-destructive">
                  {errors.priority.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label htmlFor="maxAttempts" className="text-sm font-medium">
                Max attempts
              </label>
              <Input
                id="maxAttempts"
                type="number"
                min={1}
                {...form.register('maxAttempts')}
              />
              {errors.maxAttempts?.message && (
                <p className="text-sm text-destructive">
                  {errors.maxAttempts.message}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="idempotencyKey" className="text-sm font-medium">
              Idempotency key (optional)
            </label>
            <Input
              id="idempotencyKey"
              placeholder="e.g. invoice-2026-001"
              {...form.register('idempotencyKey')}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="runAt" className="text-sm font-medium">
              Schedule execution (optional)
            </label>
            <Input
              id="runAt"
              type="datetime-local"
              {...form.register('runAt')}
            />
          </div>
        </form>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>

          <Button
            type="submit"
            form="create-job-form"
            disabled={form.formState.isSubmitting}
          >
            Create Job
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
