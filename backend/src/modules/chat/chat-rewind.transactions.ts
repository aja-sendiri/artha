import { AppException } from '../../exceptions/app-exception.js';
import type { JobQueue } from '../../jobs/job-queue.dto.js';
import { decideApprovalInTransaction } from '../approvals/approvals.transactions.js';
import { insertedIdRowSchema } from './chat.schemas.js';
import { resolveWaitingInputRunsInTransaction, type SqlTxExecutor } from './chat.transactions.js';

export const REWIND_REJECTION_REASON = 'Dibatalkan karena percakapan diputar balik.';

export async function rewindConversationInTransaction(
  txExecutor: SqlTxExecutor,
  conversationId: string,
  messageId: string,
  userId: string,
  workspaceId: string,
  jobQueue: JobQueue,
): Promise<number> {
  await txExecutor.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [userId]);

  const scope = [conversationId, userId, workspaceId];
  const targetRows = await txExecutor.query(
    `select id from public.chat_messages
     where conversation_id = $1 and user_id = $2 and workspace_id = $3 and id = $4 and role = 'user'`,
    [...scope, messageId],
  );
  if (targetRows.length === 0) {
    throw new AppException(404, 'Pesan tidak ditemukan.');
  }

  const activeRuns = await txExecutor.query(
    `select id from public.agent_runs
     where conversation_id = $1 and user_id = $2 and workspace_id = $3
       and status in ('queued', 'running')
     limit 1`,
    scope,
  );
  if (activeRuns.length > 0) {
    throw new AppException(409, 'Tunggu jawaban selesai atau hentikan dulu sebelum memutar balik.');
  }
  await resolveWaitingInputRunsInTransaction(txExecutor, conversationId, userId, workspaceId);

  const pendingDrafts = await txExecutor.query(
    `select id from public.action_drafts
     where session_id = $1 and user_id = $2 and workspace_id = $3
       and status = 'pending_review'
       and created_at >= (select created_at from public.chat_messages where id = $4)`,
    [...scope, messageId],
  );
  const reviewedAt = new Date().toISOString();
  let cancelledDrafts = 0;
  for (const row of pendingDrafts) {
    const { id } = insertedIdRowSchema.parse(row);
    const rejected = await decideApprovalInTransaction(
      txExecutor,
      id,
      'rejected',
      reviewedAt,
      userId,
      workspaceId,
      {
        user_id: userId,
        workspace_id: workspaceId,
        entity_type: 'action_draft',
        entity_id: id,
        event: 'approval_rejected',
        metadata: {
          decision: 'reject',
          previous_status: 'pending_review',
          next_status: 'rejected',
          reviewed_at: reviewedAt,
          decision_note: REWIND_REJECTION_REASON,
        },
      },
      jobQueue,
      REWIND_REJECTION_REASON,
    );
    if (rejected !== null) cancelledDrafts += 1;
  }

  await txExecutor.query(
    `delete from public.chat_messages
     where conversation_id = $1 and user_id = $2 and workspace_id = $3
       and created_at >= (select created_at from public.chat_messages where id = $4)`,
    [...scope, messageId],
  );
  return cancelledDrafts;
}
