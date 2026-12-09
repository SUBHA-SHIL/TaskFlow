
import { z } from 'zod';

export const createJobSchema = z.object({
  jobType: z
    .string()
    .trim()
    .min(1, 'Job type is required'),

  payload: z
    .string()
    .min(1, 'Payload is required')
    .refine((value) => {
      try {
        const parsed: unknown = JSON.parse(value);

        return (
          typeof parsed === 'object' &&
          parsed !== null &&
          !Array.isArray(parsed)
        );
      } catch {
        return false;
      }
    }, 'Payload must be a valid JSON object'),

  priority: z.coerce
    .number()
    .int()
    .min(0, 'Priority must be at least 0')
    .max(10, 'Priority cannot exceed 10'),

  maxAttempts: z.coerce
    .number()
    .int()
    .min(1, 'Maximum attempts must be at least 1'),

  idempotencyKey: z.string(),

  runAt: z.string(),
});

export type CreateJobFormValues = z.infer<typeof createJobSchema>;
