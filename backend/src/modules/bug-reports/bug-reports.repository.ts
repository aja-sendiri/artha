import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { isUniqueViolation } from '../../lib/db-helpers.js';
import { getJobSqlClient } from '../../jobs/job-queue.js';
import { createBunSqlExecutor } from '../../jobs/postgres-job-queue.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import {
  BUG_REPORT_COLUMNS,
  BUG_REPORT_SCREENSHOT_BUCKET,
  bugReportRowSchema,
  type BugReportRecord,
  type BugReportsRepository,
} from './bug-reports.dto.js';

function throwSanitizedBugReportsDbError(
  operation: string,
  error: { readonly code?: string | undefined; readonly message: string },
  publicMessage: string,
): never {
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      scope: 'bug_reports_repository',
      operation,
      code: error.code ?? null,
    }),
  );
  throw new AppException(500, publicMessage);
}

function parseBugReportRows(data: unknown): BugReportRecord[] {
  const parsed = z.array(bugReportRowSchema).safeParse(data ?? []);
  if (!parsed.success) {
    throwSanitizedBugReportsDbError(
      'parseBugReportRows',
      { code: 'ZOD_VALIDATION', message: 'invalid bug report rows' },
      'Data laporan bug tidak valid.',
    );
  }
  return parsed.data;
}

function parseSingleBugReportRow(data: unknown): BugReportRecord {
  const parsed = bugReportRowSchema.safeParse(data);
  if (!parsed.success) {
    throwSanitizedBugReportsDbError(
      'parseSingleBugReportRow',
      { code: 'ZOD_VALIDATION', message: 'invalid bug report row' },
      'Data laporan bug tidak valid.',
    );
  }
  return parsed.data;
}

export const defaultBugReportsRepository: BugReportsRepository = {
  async countByUserSince(userId, sinceIso) {
    const { count, error } = await getSupabaseAdmin()
      .from('bug_reports')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', sinceIso);

    if (error !== null) {
      throwSanitizedBugReportsDbError('countByUserSince', error, 'Gagal memeriksa kuota laporan bug.');
    }
    return count ?? 0;
  },

  async listByUser(userId, workspaceId, query) {
    const { data, error } = await getSupabaseAdmin()
      .from('bug_reports')
      .select(BUG_REPORT_COLUMNS)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(query.limit);

    if (error !== null) {
      throwSanitizedBugReportsDbError('listByUser', error, 'Gagal memuat laporan bug.');
    }
    return parseBugReportRows(data);
  },

  async findByRequestId(userId, workspaceId, requestId) {
    const { data, error } = await getSupabaseAdmin()
      .from('bug_reports')
      .select(BUG_REPORT_COLUMNS)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .eq('request_id', requestId)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedBugReportsDbError('findByRequestId', error, 'Gagal memeriksa laporan bug.');
    }
    return data !== null ? parseSingleBugReportRow(data) : null;
  },

  async findById(id, userId, workspaceId) {
    const { data, error } = await getSupabaseAdmin()
      .from('bug_reports')
      .select(BUG_REPORT_COLUMNS)
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedBugReportsDbError('findById', error, 'Gagal memeriksa laporan bug.');
    }
    return data !== null ? parseSingleBugReportRow(data) : null;
  },

  async createForUser(userId, workspaceId, input) {
    const { data, error } = await getSupabaseAdmin()
      .from('bug_reports')
      .insert({
        user_id: userId,
        workspace_id: workspaceId,
        title: input.title,
        description: input.description,
        category: input.category,
        page_url: input.page_url,
        user_agent: input.user_agent,
        status: 'queued',
        request_id: input.request_id,
        screenshot_path: input.screenshot_path ?? null,
        screenshot_file_name: input.screenshot?.file_name ?? null,
        screenshot_mime_type: input.screenshot?.mime_type ?? null,
        screenshot_file_size: input.screenshot?.file_size ?? null,
      })
      .select(BUG_REPORT_COLUMNS)
      .single();

    if (error !== null) {
      if (isUniqueViolation(error)) {
        throw error;
      }
      throwSanitizedBugReportsDbError('createForUser', error, 'Gagal menyimpan laporan bug.');
    }
    return parseSingleBugReportRow(data);
  },

  async markFailedById(id, userId, workspaceId, message) {
    const { data, error } = await getSupabaseAdmin()
      .from('bug_reports')
      .update({
        status: 'failed',
        error_message: message,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .eq('status', 'queued')
      .is('github_issue_url', null)
      .select(BUG_REPORT_COLUMNS)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedBugReportsDbError('markFailedById', error, 'Gagal memperbarui status laporan bug.');
    }
    return data !== null ? parseSingleBugReportRow(data) : null;
  },

  async resetFailedForRetry(id, userId, workspaceId) {
    let rows: readonly unknown[];
    try {
      rows = await createBunSqlExecutor(getJobSqlClient()).query(
        `update public.bug_reports
         set status = 'queued',
             error_message = null,
             retry_count = retry_count + 1,
             updated_at = now()
         where id = $1
           and user_id = $2
           and workspace_id = $3
           and status = 'failed'
           and github_issue_url is null
         returning ${BUG_REPORT_COLUMNS}`,
        [id, userId, workspaceId],
      );
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
          ? error.code
          : undefined;
      throwSanitizedBugReportsDbError(
        'resetFailedForRetry',
        { code, message: 'failed to reset bug report for retry' },
        'Gagal memproses ulang laporan bug.',
      );
    }
    return rows[0] !== undefined ? parseSingleBugReportRow(rows[0]) : null;
  },
  async uploadScreenshot(path, bytes, mimeType) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.storage
      .from(BUG_REPORT_SCREENSHOT_BUCKET)
      .upload(path, bytes, { contentType: mimeType, upsert: false });
    if (error !== null) {
      throwSanitizedBugReportsDbError(
        'uploadScreenshot',
        { message: error.message },
        'Gagal mengunggah lampiran laporan bug.',
      );
    }
  },

  async removeScreenshot(path) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.storage.from(BUG_REPORT_SCREENSHOT_BUCKET).remove([path]);
    if (error !== null) {
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          scope: 'bug_reports_repository',
          operation: 'removeScreenshot',
          code: null,
        }),
      );
    }
  },

  async createScreenshotSignedUrl(path, expiresInSeconds) {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.storage
        .from(BUG_REPORT_SCREENSHOT_BUCKET)
        .createSignedUrl(path, expiresInSeconds);
      if (error !== null || data === null) {
        console.error(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            scope: 'bug_reports_repository',
            operation: 'createScreenshotSignedUrl',
            code: null,
          }),
        );
        return null;
      }
      return typeof data.signedUrl === 'string' && data.signedUrl.trim() !== ''
        ? data.signedUrl
        : null;
    } catch {
      return null;
    }
  },
};
