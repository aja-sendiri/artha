import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import type { getSupabaseAdmin } from '../../lib/supabase.js';
import { approvalStatusSchema } from '../approvals/approvals.request.js';
import type { ChatDraftStatusSnapshot } from './chat.dto.js';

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
