import { z } from 'zod';

const NO_CRLF_REGEX = /^[^\r\n]*$/;

const isoDateStringSchema = z
  .string()
  .trim()
  .refine((val) => {
    // Require ISO 8601 date-time with explicit time & timezone offset or Z to avoid ambiguous server-local parsing
    const isoRegex =
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
    if (!isoRegex.test(val)) return false;
    const parsed = new Date(val);
    return !Number.isNaN(parsed.getTime());
  }, 'scheduledAt must be a valid ISO 8601 timestamp with timezone (e.g. 2026-12-10T18:00:00.000Z)');

export const scheduleEmailSchema = z
  .object({
    recipient: z
      .string({ required_error: 'Recipient email is required' })
      .trim()
      .min(3, 'Recipient email is required')
      .max(320, 'Recipient email must not exceed 320 characters')
      .regex(NO_CRLF_REGEX, 'Recipient email contains invalid line break characters')
      .email('Please provide a valid recipient email address'),
    subject: z
      .string({ required_error: 'Subject is required' })
      .trim()
      .min(1, 'Subject cannot be empty')
      .max(500, 'Subject must not exceed 500 characters')
      .regex(NO_CRLF_REGEX, 'Subject must not contain newline characters'),
    body: z
      .string({ required_error: 'Email body is required' })
      .trim()
      .min(1, 'Email body cannot be empty')
      .max(50000, 'Email body must not exceed 50,000 characters'),
    scheduledAt: isoDateStringSchema.optional(),
    immediate: z.boolean().optional().default(false),
    idempotencyKey: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .regex(/^[a-zA-Z0-9_-]+$/, 'idempotencyKey may only contain alphanumeric characters, - and _')
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.immediate) {
      return;
    }

    if (!data.scheduledAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scheduledAt'],
        message: 'scheduledAt is required unless immediate is true',
      });
      return;
    }

    const scheduledDate = new Date(data.scheduledAt);
    if (scheduledDate.getTime() <= Date.now()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scheduledAt'],
        message: 'Scheduled date and time must be in the future',
      });
    }
  });

export const emailIdParamSchema = z.object({
  id: z.string().uuid('Invalid email ID format (expected UUID)'),
});

export const listEmailsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z
    .enum(['pending', 'scheduled', 'processing', 'sent', 'failed', 'cancelled'])
    .optional(),
  search: z.string().trim().max(200).optional(),
  sortBy: z.enum(['scheduledAt', 'createdAt']).default('scheduledAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
