import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import type { getSupabaseAdmin } from '../../lib/supabase.js';
import { approvalStatusSchema } from '../approvals/approvals.request.js';
import type { ToolCallRecord } from './agent/agent.dto.js';
import type { ChatDraftStatusSnapshot } from './chat.dto.js';

export const DRAFT_TOOL_NAMES = new Set([
  'create_action_draft',
  'draft_google_sheet_create',
  'draft_google_sheet_append_rows',
  'draft_google_sheet_update_range',
  'draft_google_doc_create',
  'draft_google_doc_edit_text',
  'draft_google_calendar_event_create',
  'draft_google_calendar_event_update',
]);

export function extractDraftIdsFromToolCalls(toolCalls: readonly ToolCallRecord[]): string[] {
  const seen = new Set<string>();
  for (const toolCall of toolCalls) {
    if (!DRAFT_TOOL_NAMES.has(toolCall.tool_name) || toolCall.status !== 'completed') {
      continue;
    }
    const rawId = toolCall.result_summary?.draft_id;
    if (typeof rawId !== 'string') {
      continue;
    }
    const trimmed = rawId.trim();
    if (z.uuid().safeParse(trimmed).success) {
      seen.add(trimmed);
    }
  }
  return Array.from(seen);
}

type SupabaseAdminClient = ReturnType<typeof getSupabaseAdmin>;

const draftStatusRowSchema = z.object({
  id: z.string(),
  status: approvalStatusSchema,
  execution_error: z.string().nullable().optional(),
});

export async function listDraftStatusesByIdsFromSupabase(
  supabase: SupabaseAdminClient,
  draftIds: readonly string[],
  userId: string,
  workspaceId: string,
): Promise<Record<string, ChatDraftStatusSnapshot>> {
  const uniqueIds = Array.from(new Set(draftIds));
  if (uniqueIds.length === 0) {
    return {};
  }

  const { data, error } = await supabase
    .from('action_drafts')
    .select('id, status, execution_error')
    .eq('user_id', userId)
    .eq('workspace_id', workspaceId)
    .in('id', uniqueIds);

  if (error !== null) {
    throw new AppException(500, 'Failed to load action draft statuses.');
  }

  const parsed = z.array(draftStatusRowSchema).safeParse(data ?? []);
  if (!parsed.success) {
    throw new AppException(500, 'Database rows for action_drafts failed validation.');
  }

  const result: Record<string, ChatDraftStatusSnapshot> = {};
  for (const row of parsed.data) {
    result[row.id] = {
      status: row.status,
      execution_error: row.execution_error ?? null,
    };
  }
  return result;
}
