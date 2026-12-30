import { z } from 'zod';

export const BUG_TITLE_MIN = 3;
export const BUG_TITLE_MAX = 120;
export const BUG_DESCRIPTION_MIN = 10;
export const BUG_DESCRIPTION_MAX = 4000;

export const BUG_REPORT_STATUSES = ['queued', 'syncing', 'synced', 'failed'] as const;
export const bugReportStatusSchema = z.enum(BUG_REPORT_STATUSES);
export type BugReportStatus = z.infer<typeof bugReportStatusSchema>;

export const bugReportResourceSchema = z.object({
  id: z.uuid(),
  code: z.string().min(1),
  title: z.string(),
  description: z.string(),
  status: bugReportStatusSchema,
  request_id: z.string(),
  github_issue_number: z.number().int().positive().nullable(),
  github_issue_url: z.string().nullable(),
  error_message: z.string().nullable(),
  synced_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type BugReportResource = z.infer<typeof bugReportResourceSchema>;

export const bugReportsListResourceSchema = z.object({
  items: z.array(bugReportResourceSchema),
});

export type BugReportsListResource = z.infer<typeof bugReportsListResourceSchema>;

export interface CreateBugReportPayload {
  readonly title: string;
  readonly description: string;
  readonly request_id: string;
}

export interface BugReportFormErrors {
  readonly title?: string | undefined;
  readonly description?: string | undefined;
}

export function isBugReportResource(value: unknown): value is BugReportResource {
  return bugReportResourceSchema.safeParse(value).success;
}

export function isBugReportsListResource(value: unknown): value is BugReportsListResource {
  return bugReportsListResourceSchema.safeParse(value).success;
}

export function createBugReportRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function validateBugReportFields(input: {
  readonly title: string;
  readonly description: string;
}): BugReportFormErrors {
  const title = input.title.trim();
  const description = input.description.trim();
  const errors: { title?: string; description?: string } = {};

  if (title.length < BUG_TITLE_MIN) {
    errors.title = `Judul bug minimal ${BUG_TITLE_MIN} karakter.`;
  } else if (title.length > BUG_TITLE_MAX) {
    errors.title = `Judul bug maksimal ${BUG_TITLE_MAX} karakter.`;
  }

  if (description.length < BUG_DESCRIPTION_MIN) {
    errors.description = `Deskripsi bug minimal ${BUG_DESCRIPTION_MIN} karakter.`;
  } else if (description.length > BUG_DESCRIPTION_MAX) {
    errors.description = `Deskripsi bug maksimal ${BUG_DESCRIPTION_MAX} karakter.`;
  }

  return errors;
}

export function hasBugReportFormErrors(errors: BugReportFormErrors): boolean {
  return errors.title !== undefined || errors.description !== undefined;
}
