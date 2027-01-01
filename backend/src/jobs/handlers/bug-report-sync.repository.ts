import { getSupabaseAdmin } from '../../lib/supabase.js';
import { getJobSqlClient } from '../job-queue.js';
import { createBunSqlExecutor, createPostgresJobQueue } from '../postgres-job-queue.js';
import { BUG_REPORT_SCREENSHOT_BUCKET } from '../../modules/bug-reports/bug-reports.dto.js';
import {
  bugReportSyncRowSchema,
  type BugReportSyncRepository,
} from './bug-report-sync.dto.js';

export function createPostgresBugReportSyncRepository(): BugReportSyncRepository {
  return {
    async findReport(bugReportId, userId, workspaceId) {
      const rows = await createBunSqlExecutor(getJobSqlClient()).query(
        `select id, code, title, description, category, page_url, user_agent, status, request_id,
                github_issue_number, github_issue_url, screenshot_path, screenshot_file_name,
                screenshot_mime_type, screenshot_file_size, created_at, synced_at,
                (github_issue_url is not null) as already_synced
         from public.bug_reports
         where id = $1
           and user_id = $2
           and workspace_id = $3`,
        [bugReportId, userId, workspaceId],
      );
      return rows[0] === undefined ? null : bugReportSyncRowSchema.parse(rows[0]);
    },

    async markSyncing(bugReportId, userId, workspaceId) {
      await createBunSqlExecutor(getJobSqlClient()).query(
        `update public.bug_reports
         set status = 'syncing', error_message = null
         where id = $1
           and user_id = $2
           and workspace_id = $3
           and github_issue_url is null`,
        [bugReportId, userId, workspaceId],
      );
    },

    async markSynced(bugReportId, userId, workspaceId, issue) {
      await createBunSqlExecutor(getJobSqlClient()).query(
        `update public.bug_reports
         set status = 'synced',
             github_issue_number = $4,
             github_issue_url = $5,
             error_message = null,
             synced_at = now()
         where id = $1
           and user_id = $2
           and workspace_id = $3`,
        [bugReportId, userId, workspaceId, issue.number, issue.url],
      );
    },

    async markFailed(bugReportId, userId, workspaceId, message) {
      await createBunSqlExecutor(getJobSqlClient()).query(
        `update public.bug_reports
         set status = 'failed', error_message = $4
         where id = $1
           and user_id = $2
           and workspace_id = $3
           and github_issue_url is null`,
        [bugReportId, userId, workspaceId, message],
      );
    },

    async markEmailWarning(bugReportId, userId, workspaceId, message) {
      await createBunSqlExecutor(getJobSqlClient()).query(
        `update public.bug_reports
         set error_message = $4
         where id = $1
           and user_id = $2
           and workspace_id = $3
           and status = 'synced'`,
        [bugReportId, userId, workspaceId, message],
      );
    },

    async markQueued(bugReportId, userId, workspaceId) {
      await createBunSqlExecutor(getJobSqlClient()).query(
        `update public.bug_reports
         set status = 'queued'
         where id = $1
           and user_id = $2
           and workspace_id = $3
           and github_issue_url is null`,
        [bugReportId, userId, workspaceId],
      );
    },

    async downloadScreenshot(storagePath) {
      try {
        const { data, error } = await getSupabaseAdmin()
          .storage.from(BUG_REPORT_SCREENSHOT_BUCKET)
          .download(storagePath);
        if (error !== null || data === null) {
          return null;
        }
        return new Uint8Array(await data.arrayBuffer());
      } catch {
        return null;
      }
    },

    async updateProgress(jobId, workerId, progress) {
      await createPostgresJobQueue(createBunSqlExecutor(getJobSqlClient())).updateProgress(
        jobId,
        workerId,
        progress,
      );
    },
  };
}
