import { AppException } from '../../exceptions/app-exception.js';
import type { JobQueue, SqlQueryExecutor } from '../../jobs/job-queue.dto.js';
import { getJobQueue, getJobSqlClient } from '../../jobs/job-queue.js';
import { createBunSqlExecutor } from '../../jobs/postgres-job-queue.js';
import {
  GOOGLE_CALENDAR_ACTION_TYPES,
  GOOGLE_WORKSPACE_ACTION_TYPES,
  isManualOnlyExternalActionType,
  type ActionDraftRowDto,
  type ApprovalPermissionScope,
  type AuditLogInputDto,
} from './approvals.dto.js';
import { ACTION_DRAFT_COLUMNS, parseActionDraftRow } from './approvals.mapper.js';

export const PENDING_REVIEW_TITLE = 'Draf menunggu persetujuan';
const MANUAL_ONLY_EXTERNAL_TYPES = [
  ...GOOGLE_WORKSPACE_ACTION_TYPES,
  ...GOOGLE_CALENDAR_ACTION_TYPES,
];

export function buildRetryJobIdempotencyKey(draftId: string, retryCount: number): string {
  return `exec:${draftId}:retry:${retryCount}`;
}

export async function decideApprovalInTransaction(
  txExecutor: SqlQueryExecutor,
  id: string,
  nextStatus: 'approved' | 'rejected',
  reviewedAt: string,
  userId: string,
  workspaceId: string,
  auditEntry: AuditLogInputDto,
  jobQueue: JobQueue,
  rejectionReason: string | null = null,
  permissionScope?: ApprovalPermissionScope,
): Promise<ActionDraftRowDto | null> {
  const persistedReason = nextStatus === 'rejected' ? rejectionReason : null;
  const updatedRows = await txExecutor.query(
    `update public.action_drafts
     set status = $1,
         reviewed_at = $2::timestamptz,
         rejection_reason = $6
     where id = $3
       and user_id = $4
       and workspace_id = $5
       and status = 'pending_review'
     returning ${ACTION_DRAFT_COLUMNS}`,
    [nextStatus, reviewedAt, id, userId, workspaceId, persistedReason],
  );

  if (updatedRows[0] === undefined) {
    return null;
  }

  const updated = parseActionDraftRow(updatedRows[0]);

  await txExecutor.query(
    `delete from public.notifications
     where action_draft_id = $1
       and user_id = $2
       and workspace_id = $3`,
    [id, userId, workspaceId],
  );

  if (
    nextStatus === 'approved' &&
    permissionScope === 'session' &&
    (updated.session_id === undefined || updated.session_id === null)
  ) {
    throw new AppException(
      400,
      'Izin sesi tidak dapat disimpan karena draf tidak terhubung ke percakapan.',
    );
  }

  await txExecutor.query(
    `insert into public.audit_logs (user_id, workspace_id, entity_type, entity_id, event, metadata)
     values ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      auditEntry.user_id,
      auditEntry.workspace_id,
      auditEntry.entity_type,
      auditEntry.entity_id,
      auditEntry.event,
      JSON.stringify(auditEntry.metadata),
    ],
  );

  if (nextStatus === 'approved') {
    const canPersistPolicy = !isManualOnlyExternalActionType(updated.action_type);
    if (
      canPersistPolicy &&
      permissionScope === 'session' &&
      updated.session_id !== undefined &&
      updated.session_id !== null
    ) {
      await txExecutor.query(
        `insert into public.chat_session_policies (user_id, workspace_id, conversation_id, action_type)
         values ($1, $2, $3, $4)
         on conflict (conversation_id, action_type) do nothing`,
        [updated.user_id, updated.workspace_id, updated.session_id, updated.action_type],
      );
    } else if (canPersistPolicy && permissionScope === 'always') {
      await txExecutor.query(
        `insert into public.workspace_action_policies (user_id, workspace_id, action_type, allow_mode)
         values ($1, $2, $3, 'always')
         on conflict (workspace_id, action_type) do update set updated_at = now()`,
        [updated.user_id, updated.workspace_id, updated.action_type],
      );
    }

    await jobQueue.enqueueApprovedAction(
      {
        draft_id: updated.id,
        user_id: updated.user_id,
        workspace_id: updated.workspace_id,
      },
      {
        tx: txExecutor,
        idempotencyKey: `exec:${updated.id}`,
      },
    );
  }

  return updated;
}

export async function decideApprovalWithOutbox(
  id: string,
  nextStatus: 'approved' | 'rejected',
  reviewedAt: string,
  userId: string,
  workspaceId: string,
  auditEntry: AuditLogInputDto,
  jobQueue?: JobQueue,
  rejectionReason: string | null = null,
  permissionScope?: ApprovalPermissionScope,
): Promise<ActionDraftRowDto | null> {
  const sql = getJobSqlClient();
  const queue = jobQueue ?? getJobQueue();

  return sql.begin(async (tx) => {
    const txExecutor = createBunSqlExecutor(tx);
    return decideApprovalInTransaction(
      txExecutor,
      id,
      nextStatus,
      reviewedAt,
      userId,
      workspaceId,
      auditEntry,
      queue,
      rejectionReason,
      permissionScope,
    );
  });
}

export async function retryFailedApprovalWithOutbox(
  id: string,
  reviewedAt: string,
  userId: string,
  workspaceId: string,
  jobQueue?: JobQueue,
): Promise<ActionDraftRowDto | null> {
  const sql = getJobSqlClient();
  const queue = jobQueue ?? getJobQueue();

  return sql.begin(async (tx) => {
    const txExecutor = createBunSqlExecutor(tx);
    const updatedRows = await txExecutor.query(
      `update public.action_drafts
       set status = 'approved',
           execution_error = null,
           retry_count = retry_count + 1,
           reviewed_at = $2::timestamptz,
           updated_at = now()
       where id = $1
         and user_id = $3
         and workspace_id = $4
         and (
           status = 'failed'
           or (
             status = 'executing'
             and action_type = any($5::text[])
             and updated_at < now() - interval '5 minutes'
           )
         )
       returning ${ACTION_DRAFT_COLUMNS}`,
      [id, reviewedAt, userId, workspaceId, MANUAL_ONLY_EXTERNAL_TYPES],
    );

    if (updatedRows[0] === undefined) {
      return null;
    }

    const updated = parseActionDraftRow(updatedRows[0]);
    const retryCount = updated.retry_count ?? 1;

    await txExecutor.query(
      `insert into public.audit_logs (user_id, workspace_id, entity_type, entity_id, event, metadata)
       values ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        userId,
        workspaceId,
        'action_draft',
        updated.id,
        'approval_retried',
        JSON.stringify({
          retry_count: retryCount,
          previous_status: 'failed',
          new_status: 'approved',
          reviewed_at: reviewedAt,
        }),
      ],
    );

    await queue.enqueueApprovedAction(
      {
        draft_id: updated.id,
        user_id: updated.user_id,
        workspace_id: updated.workspace_id,
      },
      {
        tx: txExecutor,
        idempotencyKey: buildRetryJobIdempotencyKey(updated.id, retryCount),
      },
    );

    return updated;
  });
}

export async function deleteDraftWithNotificationsInTransaction(
  txExecutor: SqlQueryExecutor,
  id: string,
  userId: string,
  workspaceId: string,
): Promise<{ readonly title: string } | null> {
  const deletedRows = await txExecutor.query(
    `delete from public.action_drafts
     where id = $1
       and user_id = $2
       and workspace_id = $3
       and status in ('pending_review', 'rejected')
     returning title`,
    [id, userId, workspaceId],
  );
  const deleted = deletedRows[0] as { readonly title?: unknown } | undefined;
  if (deleted !== undefined) {
    await txExecutor.query(
      `delete from public.notifications
       where action_draft_id = $1
         and title = $2
         and user_id = $3
         and workspace_id = $4`,
      [id, PENDING_REVIEW_TITLE, userId, workspaceId],
    );
    return { title: String(deleted.title ?? '') };
  }

  const existingRows = await txExecutor.query(
    `select status
     from public.action_drafts
     where id = $1
       and user_id = $2
       and workspace_id = $3
     limit 1`,
    [id, userId, workspaceId],
  );
  const existing = existingRows[0] as { readonly status?: unknown } | undefined;
  if (existing === undefined) {
    return null;
  }
  throw new AppException(
    409,
    `Draf dengan status "${String(existing.status)}" tidak dapat dihapus.`,
  );
}

export async function deleteDraftWithNotifications(
  id: string,
  userId: string,
  workspaceId: string,
): Promise<{ readonly title: string } | null> {
  const sql = getJobSqlClient();
  return sql.begin(async (tx) =>
    deleteDraftWithNotificationsInTransaction(createBunSqlExecutor(tx), id, userId, workspaceId),
  );
}
