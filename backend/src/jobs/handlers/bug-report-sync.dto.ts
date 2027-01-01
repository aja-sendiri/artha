import { z } from 'zod';
import { nullableTimestampSchema, timestampSchema } from '../../lib/db-helpers.js';

export const bugReportSyncRowSchema = z.object({
  id: z.string(),
  code: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.enum(['ui', 'chat', 'email', 'sync', 'other']).default('other'),
  page_url: z.string().nullable().default(null),
  user_agent: z.string().nullable().default(null),
  status: z.enum(['queued', 'syncing', 'synced', 'failed']),
  request_id: z.string(),
  github_issue_number: z.number().int().positive().nullable(),
  github_issue_url: z.string().nullable(),
  screenshot_path: z.string().nullable().default(null),
  screenshot_file_name: z.string().nullable().default(null),
  screenshot_mime_type: z.enum(['image/png', 'image/jpeg', 'image/webp']).nullable().default(null),
  screenshot_file_size: z.number().int().nonnegative().nullable().default(null),
  already_synced: z.boolean(),
  created_at: timestampSchema,
  synced_at: nullableTimestampSchema,
});

export interface BugReportSyncScreenshot {
  readonly bytes: Uint8Array;
  readonly mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  readonly fileName: string;
  readonly fileSize: number;
}

export type BugReportSyncRow = z.infer<typeof bugReportSyncRowSchema>;

export interface BugReportSyncRepository {
  findReport(
    bugReportId: string,
    userId: string,
    workspaceId: string,
  ): Promise<BugReportSyncRow | null>;
  markSyncing(bugReportId: string, userId: string, workspaceId: string): Promise<void>;
  markSynced(
    bugReportId: string,
    userId: string,
    workspaceId: string,
    issue: { readonly number: number; readonly url: string },
  ): Promise<void>;
  markFailed(
    bugReportId: string,
    userId: string,
    workspaceId: string,
    message: string,
  ): Promise<void>;
  markEmailWarning(
    bugReportId: string,
    userId: string,
    workspaceId: string,
    message: string,
  ): Promise<void>;
  markQueued(bugReportId: string, userId: string, workspaceId: string): Promise<void>;
  downloadScreenshot(storagePath: string): Promise<Uint8Array | null>;
  updateProgress(jobId: string, workerId: string, progress: number): Promise<void>;
}
