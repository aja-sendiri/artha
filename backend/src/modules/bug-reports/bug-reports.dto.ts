import { z } from 'zod';
import { nullableTimestampSchema, timestampSchema } from '../../lib/db-helpers.js';

export const MIN_BUG_TITLE_CHARS = 3;
export const MAX_BUG_TITLE_CHARS = 120;
export const MIN_BUG_DESCRIPTION_CHARS = 10;
export const MAX_BUG_DESCRIPTION_CHARS = 4000;
export const MAX_BUG_REPORT_BODY_BYTES = 16 * 1024;
export const MAX_BUG_REPORTS_LIMIT = 50;
export const DEFAULT_BUG_REPORTS_LIMIT = 20;

export const BUG_REPORT_STATUSES = ['queued', 'syncing', 'synced', 'failed'] as const;
export const bugReportStatusSchema = z.enum(BUG_REPORT_STATUSES);
export type BugReportStatus = z.infer<typeof bugReportStatusSchema>;

export const BUG_REPORT_COLUMNS =
  'id, user_id, workspace_id, code, title, description, status, request_id, github_issue_number, github_issue_url, error_message, synced_at, created_at, updated_at';

export const bugReportRowSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  workspace_id: z.string().nullable(),
  code: z.string(),
  title: z.string(),
  description: z.string(),
  status: bugReportStatusSchema,
  request_id: z.string(),
  github_issue_number: z.number().int().positive().nullable(),
  github_issue_url: z.string().nullable(),
  error_message: z.string().nullable(),
  synced_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

export type BugReportRecord = z.infer<typeof bugReportRowSchema>;

export interface BugReportResource {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly description: string;
  readonly status: BugReportStatus;
  readonly request_id: string;
  readonly github_issue_number: number | null;
  readonly github_issue_url: string | null;
  readonly error_message: string | null;
  readonly synced_at: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface CreateBugReportDto {
  readonly title: string;
  readonly description: string;
}

export interface CreateBugReportInputDto extends CreateBugReportDto {
  readonly request_id: string;
}

export interface ListBugReportsQueryDto {
  readonly limit: number;
}

export interface BugReportsRepository {
  listByUser(
    userId: string,
    workspaceId: string,
    query: ListBugReportsQueryDto,
  ): Promise<BugReportRecord[]>;
  findByRequestId(
    userId: string,
    workspaceId: string,
    requestId: string,
  ): Promise<BugReportRecord | null>;
  createForUser(
    userId: string,
    workspaceId: string,
    input: CreateBugReportInputDto,
  ): Promise<BugReportRecord>;
}
