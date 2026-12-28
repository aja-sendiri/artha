import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import type {
  AuditLogEntryDto,
  AuditLogsRepository,
  ListAuditLogsQueryDto,
} from './audit-logs.dto.js';

const AUDIT_LOG_COLUMNS = 'id, user_id, entity_type, entity_id, event, metadata, created_at';

const auditLogRowsSchema = z.array(
  z.object({
    id: z.string(),
    user_id: z.string(),
    entity_type: z.string(),
    entity_id: z.string().nullable(),
    event: z.string(),
    metadata: z.record(z.string(), z.unknown()),
    created_at: z.string(),
  }),
);

const draftTitleRowsSchema = z.array(z.object({ id: z.string(), title: z.string() }));

function failQuery(action: string, message: string): never {
  console.error(`Failed to ${action}:`, message);
  throw new AppException(500, 'Terjadi kesalahan pada server. Silakan coba lagi.');
}

export const supabaseAuditLogsRepository: AuditLogsRepository = {
  async list(query, userId, workspaceId) {
    let builder = getSupabaseAdmin()
      .from('audit_logs')
      .select(AUDIT_LOG_COLUMNS)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(query.limit);

    if (query.entity_type !== undefined) {
      builder = builder.eq('entity_type', query.entity_type);
    }

    const { data, error } = await builder;
    if (error !== null) failQuery('list audit logs', error.message);

    const parsed = auditLogRowsSchema.safeParse(data ?? []);
    if (!parsed.success) failQuery('parse audit logs', parsed.error.message);
    return parsed.data;
  },

  async findDraftTitles(draftIds, userId, workspaceId) {
    const { data, error } = await getSupabaseAdmin()
      .from('action_drafts')
      .select('id, title')
      .in('id', [...draftIds])
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId);
    if (error !== null) failQuery('find audit draft titles', error.message);

    const parsed = draftTitleRowsSchema.safeParse(data ?? []);
    if (!parsed.success) failQuery('parse audit draft titles', parsed.error.message);
    return new Map(parsed.data.map((row) => [row.id, row.title]));
  },
};

export async function listAuditLogs(
  query: ListAuditLogsQueryDto,
  userId: string,
  workspaceId: string,
  repo: AuditLogsRepository = supabaseAuditLogsRepository,
): Promise<AuditLogEntryDto[]> {
  const rows = await repo.list(query, userId, workspaceId);
  const draftIds = new Set<string>();
  for (const row of rows) {
    if (row.entity_type === 'action_draft' && row.entity_id !== null) draftIds.add(row.entity_id);
  }
  const titles =
    draftIds.size === 0
      ? new Map<string, string>()
      : await repo.findDraftTitles([...draftIds], userId, workspaceId);
  return rows.map((row) => ({ ...row, draft_title: titles.get(row.entity_id ?? '') ?? null }));
}
