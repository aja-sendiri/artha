import { z } from 'zod';
import { nullableTimestampSchema, timestampSchema } from '../../lib/db-helpers.js';

export const MIN_BUG_TITLE_CHARS = 3;
export const MAX_BUG_TITLE_CHARS = 120;
export const MIN_BUG_DESCRIPTION_CHARS = 10;
export const MAX_BUG_DESCRIPTION_CHARS = 4000;
export const MAX_BUG_REPORT_BODY_BYTES = 16 * 1024;
export const MAX_BUG_REPORT_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_BUG_REPORT_SCREENSHOT_BYTES = 5 * 1024 * 1024;
export const MAX_BUG_REPORTS_LIMIT = 50;
export const DEFAULT_BUG_REPORTS_LIMIT = 20;

export const BUG_REPORT_SCREENSHOT_BUCKET = 'bug-report-screenshots';
export const BUG_REPORT_SCREENSHOT_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const bugReportScreenshotMimeSchema = z.enum(BUG_REPORT_SCREENSHOT_MIME_TYPES);
export type BugReportScreenshotMime = z.infer<typeof bugReportScreenshotMimeSchema>;
export const BUG_REPORT_SCREENSHOT_SIGNED_URL_TTL_SECONDS = 300;

export const BUG_REPORT_STATUSES = ['queued', 'syncing', 'synced', 'failed'] as const;
export const bugReportStatusSchema = z.enum(BUG_REPORT_STATUSES);
export type BugReportStatus = z.infer<typeof bugReportStatusSchema>;

export const BUG_REPORT_CATEGORIES = ['ui', 'chat', 'email', 'sync', 'other'] as const;
export const bugReportCategorySchema = z.enum(BUG_REPORT_CATEGORIES);
export type BugReportCategory = z.infer<typeof bugReportCategorySchema>;

export const MAX_BUG_REPORT_PAGE_URL_CHARS = 500;
export const MAX_BUG_REPORT_USER_AGENT_CHARS = 300;
export const DEFAULT_BUG_REPORTS_DAILY_LIMIT = 10;
export const MIN_BUG_REPORTS_DAILY_LIMIT = 1;
export const MAX_BUG_REPORTS_DAILY_LIMIT = 100;

export const BUG_REPORT_COLUMNS =
  'id, user_id, workspace_id, code, title, description, category, page_url, user_agent, status, request_id, github_issue_number, github_issue_url, error_message, synced_at, retry_count, screenshot_path, screenshot_file_name, screenshot_mime_type, screenshot_file_size, created_at, updated_at';

export const bugReportRowSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  workspace_id: z.string().nullable(),
  code: z.string(),
  title: z.string(),
  description: z.string(),
  category: bugReportCategorySchema,
  page_url: z.string().nullable(),
  user_agent: z.string().nullable(),
  status: bugReportStatusSchema,
  request_id: z.string(),
  github_issue_number: z.number().int().positive().nullable(),
  github_issue_url: z.string().nullable(),
  error_message: z.string().nullable(),
  synced_at: nullableTimestampSchema,
  retry_count: z.number().int().nonnegative(),
  screenshot_path: z.string().nullable(),
  screenshot_file_name: z.string().nullable(),
  screenshot_mime_type: bugReportScreenshotMimeSchema.nullable(),
  screenshot_file_size: z.number().int().nonnegative().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

export type BugReportRecord = z.infer<typeof bugReportRowSchema>;

export interface BugReportScreenshotResource {
  readonly file_name: string;
  readonly mime_type: BugReportScreenshotMime;
  readonly file_size: number;
}

export interface BugReportResource {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly description: string;
  readonly category: BugReportCategory;
  readonly page_url: string | null;
  readonly user_agent: string | null;
  readonly status: BugReportStatus;
  readonly request_id: string;
  readonly github_issue_number: number | null;
  readonly github_issue_url: string | null;
  readonly error_message: string | null;
  readonly synced_at: string | null;
  readonly retry_count: number;
  readonly screenshot: BugReportScreenshotResource | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface BugReportScreenshotDownloadResource {
  readonly url: string;
  readonly expires_in: number;
  readonly file_name: string;
}

export interface BugReportScreenshotUploadDto {
  readonly file_name: string;
  readonly mime_type: BugReportScreenshotMime;
  readonly file_size: number;
  readonly bytes: Uint8Array;
}

export interface CreateBugReportDto {
  readonly title: string;
  readonly description: string;
  readonly category: BugReportCategory;
  readonly page_url: string | null;
  readonly user_agent: string | null;
}

export interface CreateBugReportInputDto extends CreateBugReportDto {
  readonly request_id: string;
  readonly screenshot_path?: string | null | undefined;
  readonly screenshot?: BugReportScreenshotUploadDto | null | undefined;
}

export interface ListBugReportsQueryDto {
  readonly limit: number;
}

export interface BugReportsRepository {
  countByUserSince(userId: string, sinceIso: string): Promise<number>;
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
  findById(
    id: string,
    userId: string,
    workspaceId: string,
  ): Promise<BugReportRecord | null>;
  createForUser(
    userId: string,
    workspaceId: string,
    input: CreateBugReportInputDto,
  ): Promise<BugReportRecord>;
  markFailedById(
    id: string,
    userId: string,
    workspaceId: string,
    message: string,
  ): Promise<BugReportRecord | null>;
  resetFailedForRetry(
    id: string,
    userId: string,
    workspaceId: string,
  ): Promise<BugReportRecord | null>;
  uploadScreenshot(
    path: string,
    bytes: Uint8Array,
    mimeType: BugReportScreenshotMime,
  ): Promise<void>;
  removeScreenshot(path: string): Promise<void>;
  createScreenshotSignedUrl(path: string, expiresInSeconds: number): Promise<string | null>;
}
