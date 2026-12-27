import type { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import {
  MAX_DASHBOARD_EVENT_ROWS,
  dashboardLayoutStateSchema,
  type DashboardActivityRowDto,
  type DashboardChatEventRowDto,
  type DashboardDraftEventRowDto,
  type DashboardFileEventRowDto,
  type DashboardLayoutState,
  type DashboardPendingDraftRowDto,
  type DashboardRepository,
} from './dashboard.dto.js';
import {
  rawActivitySchema,
  rawChatEventSchema,
  rawDraftEventSchema,
  rawFileEventSchema,
  rawPendingDraftSchema,
} from './dashboard.schemas.js';

export function throwSanitizedDashboardDbError(
  operation: string,
  error: { readonly code?: string | undefined; readonly message: string },
  publicMessage: string,
): never {
  console.error(
    JSON.stringify({
      scope: 'dashboard_repository',
      operation,
      code: error.code ?? null,
    }),
  );
  throw new AppException(500, publicMessage);
}

function safeParseList<T>(
  rows: readonly unknown[] | null,
  schema: z.ZodType<T>,
  operation: string,
): T[] {
  const result: T[] = [];
  for (const row of rows ?? []) {
    const parsed = schema.safeParse(row);
    if (!parsed.success) {
      throwSanitizedDashboardDbError(
        operation,
        { code: 'ZOD_VALIDATION', message: 'invalid row' },
        'Data dashboard tidak valid.',
      );
    }
    result.push(parsed.data);
  }
  return result;
}

function extractLayout(data: unknown): unknown {
  if (data !== null && typeof data === 'object' && 'dashboard_layout' in data) {
    return (data as { dashboard_layout: unknown }).dashboard_layout;
  }
  return null;
}

export const defaultDashboardRepository: DashboardRepository = {
  async workspaceExistsForOwner(workspaceId, userId) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('workspaces')
      .select('id')
      .eq('id', workspaceId)
      .eq('owner_id', userId)
      .maybeSingle();
    if (error !== null) {
      throwSanitizedDashboardDbError(
        'workspaceExistsForOwner',
        error,
        'Gagal memverifikasi kepemilikan workspace.',
      );
    }
    return data !== null;
  },

  async countPendingDrafts(userId, workspaceId) {
    const supabase = getSupabaseAdmin();
    const { count, error } = await supabase
      .from('action_drafts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .eq('status', 'pending_review');
    if (error !== null) {
      throwSanitizedDashboardDbError('countPendingDrafts', error, 'Gagal memuat jumlah persetujuan.');
    }
    return count ?? 0;
  },

  async countExecutedDrafts(userId, workspaceId) {
    const supabase = getSupabaseAdmin();
    const { count, error } = await supabase
      .from('action_drafts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .eq('status', 'executed');
    if (error !== null) {
      throwSanitizedDashboardDbError('countExecutedDrafts', error, 'Gagal memuat jumlah aksi selesai.');
    }
    return count ?? 0;
  },

  async countLibraryFiles(userId, workspaceId) {
    const supabase = getSupabaseAdmin();
    const { count, error } = await supabase
      .from('context_files')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .eq('scope', 'library');
    if (error !== null) {
      throwSanitizedDashboardDbError('countLibraryFiles', error, 'Gagal memuat jumlah berkas.');
    }
    return count ?? 0;
  },

  async countConversations(userId, workspaceId) {
    const supabase = getSupabaseAdmin();
    const { count, error } = await supabase
      .from('conversations')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId);
    if (error !== null) {
      throwSanitizedDashboardDbError('countConversations', error, 'Gagal memuat jumlah percakapan.');
    }
    return count ?? 0;
  },

  async listDraftEventsSince(userId, workspaceId, status, sinceIso) {
    const supabase = getSupabaseAdmin();
    const base = supabase
      .from('action_drafts')
      .select('status, action_type, created_at, executed_at')
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .eq('status', status);

    const { data, error } =
      status === 'executed'
        ? await base
            .or(`executed_at.gte.${sinceIso},and(executed_at.is.null,created_at.gte.${sinceIso})`)
            .order('executed_at', { ascending: false, nullsFirst: false })
            .limit(MAX_DASHBOARD_EVENT_ROWS)
        : await base
            .gte('created_at', sinceIso)
            .order('created_at', { ascending: false })
            .limit(MAX_DASHBOARD_EVENT_ROWS);

    if (error !== null) {
      throwSanitizedDashboardDbError('listDraftEventsSince', error, 'Gagal memuat tren usulan aksi.');
    }
    const parsed = safeParseList(data, rawDraftEventSchema, 'listDraftEventsSince');
    return parsed.map<DashboardDraftEventRowDto>((row) => ({
      status: row.status,
      action_type: row.action_type,
      timestamp: status === 'executed' ? (row.executed_at ?? row.created_at) : row.created_at,
    }));
  },

  async listFileEventsSince(userId, workspaceId, sinceIso) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('context_files')
      .select('source_type, created_at')
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .eq('scope', 'library')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(MAX_DASHBOARD_EVENT_ROWS);
    if (error !== null) {
      throwSanitizedDashboardDbError('listFileEventsSince', error, 'Gagal memuat tren berkas.');
    }
    return safeParseList<DashboardFileEventRowDto>(data, rawFileEventSchema, 'listFileEventsSince');
  },

  async listChatEventsSince(userId, workspaceId, sinceIso) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('conversations')
      .select('id, title, created_at')
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(MAX_DASHBOARD_EVENT_ROWS);
    if (error !== null) {
      throwSanitizedDashboardDbError('listChatEventsSince', error, 'Gagal memuat tren percakapan.');
    }
    return safeParseList<DashboardChatEventRowDto>(data, rawChatEventSchema, 'listChatEventsSince');
  },

  async listPendingDrafts(userId, workspaceId, limit) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('action_drafts')
      .select('id, title, action_type, status, total_amount, duplicate_warning, confidence_score, created_at')
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .eq('status', 'pending_review')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error !== null) {
      throwSanitizedDashboardDbError('listPendingDrafts', error, 'Gagal memuat daftar menunggu persetujuan.');
    }
    return safeParseList<DashboardPendingDraftRowDto>(data, rawPendingDraftSchema, 'listPendingDrafts');
  },

  async listRecentActivities(userId, workspaceId, sinceIso, limit) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('audit_logs')
      .select('id, entity_type, entity_id, event, created_at')
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error !== null) {
      throwSanitizedDashboardDbError('listRecentActivities', error, 'Gagal memuat aktivitas terbaru.');
    }
    return safeParseList<DashboardActivityRowDto>(data, rawActivitySchema, 'listRecentActivities');
  },

  async findDashboardLayout(userId, workspaceId) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('user_workspace_preferences')
      .select('dashboard_layout')
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();
    if (error !== null) {
      throwSanitizedDashboardDbError('findDashboardLayout', error, 'Gagal memuat tata letak dashboard.');
    }
    const rawLayout = extractLayout(data);
    if (rawLayout === null) {
      return null;
    }
    const parsed = dashboardLayoutStateSchema.safeParse(rawLayout);
    if (!parsed.success) {
      console.error(
        JSON.stringify({
          scope: 'dashboard_repository',
          operation: 'findDashboardLayout',
          code: 'INVALID_LAYOUT',
        }),
      );
      return null;
    }
    return parsed.data;
  },

  async upsertDashboardLayout(userId, workspaceId, layout: DashboardLayoutState) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('user_workspace_preferences')
      .upsert(
        {
          user_id: userId,
          workspace_id: workspaceId,
          dashboard_layout: layout,
        },
        { onConflict: 'user_id,workspace_id' },
      )
      .select('dashboard_layout')
      .single();
    if (error !== null) {
      throwSanitizedDashboardDbError('upsertDashboardLayout', error, 'Gagal menyimpan tata letak dashboard.');
    }
    const parsed = dashboardLayoutStateSchema.safeParse(extractLayout(data));
    if (!parsed.success) {
      throwSanitizedDashboardDbError(
        'upsertDashboardLayout',
        { code: 'ZOD_VALIDATION', message: 'invalid saved layout' },
        'Tata letak dashboard yang disimpan tidak valid.',
      );
    }
    return parsed.data;
  },
};
