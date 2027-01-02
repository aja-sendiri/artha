import { AppException } from '../../exceptions/app-exception.js';
import type { SqlTxExecutor } from './chat.transactions.js';

export async function deleteConversationInTransaction(
  txExecutor: SqlTxExecutor,
  conversationId: string,
  userId: string,
  workspaceId: string,
): Promise<boolean> {
  await txExecutor.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [userId]);

  const scope = [conversationId, userId, workspaceId];
  const lockedRows = await txExecutor.query(
    `select id from public.conversations
     where id = $1
       and user_id = $2
       and workspace_id = $3
     for update`,
    scope,
  );
  if (lockedRows.length === 0) {
    return false;
  }

  const activeRuns = await txExecutor.query(
    `select id from public.agent_runs
     where conversation_id = $1
       and user_id = $2
       and workspace_id = $3
       and status in ('queued', 'running', 'waiting_input')
     limit 1`,
    scope,
  );
  if (activeRuns.length > 0) {
    throw new AppException(409, 'Percakapan tidak dapat dihapus selama agen masih berjalan.');
  }

  const deletedRows = await txExecutor.query(
    `delete from public.conversations
     where id = $1
       and user_id = $2
       and workspace_id = $3
     returning id`,
    scope,
  );
  return deletedRows.length > 0;
}
