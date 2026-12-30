import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import {
  BUG_REPORT_COLUMNS,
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

  async createForUser(userId, workspaceId, input) {
    const { data, error } = await getSupabaseAdmin()
      .from('bug_reports')
      .insert({
        user_id: userId,
        workspace_id: workspaceId,
        title: input.title,
        description: input.description,
        status: 'queued',
        request_id: input.request_id,
      })
      .select(BUG_REPORT_COLUMNS)
      .single();

    if (error !== null) {
      throwSanitizedBugReportsDbError('createForUser', error, 'Gagal menyimpan laporan bug.');
    }
    return parseSingleBugReportRow(data);
  },
};
