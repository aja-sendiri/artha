import { AppException } from '../../exceptions/app-exception.js';
import type { JobQueue } from '../../jobs/job-queue.dto.js';
import { isEmptyRichHtml, sanitizeEmailHtml } from '../../lib/email-rich-html.js';
import { applyDraftEdit } from './approvals-edit.js';
import { validateStockActionPayload } from './approvals-payload.js';
import {
  isGoogleCalendarActionType,
  isGoogleWorkspaceActionType,
  isManualOnlyExternalActionType,
  type ActionDraftRowDto,
  type ApprovalDecisionDto,
  type ApprovalsListWithMetaDto,
  type ApprovalsRepository,
  type AuditLogInputDto,
  type CreateApprovalDto,
  type EditApprovalDto,
  type ListApprovalsQueryDto,
} from './approvals.dto.js';
import {
  computeStatusCounts,
  filterApprovalRowsInMemory,
  resolvePagination,
} from './approvals.queries.js';
import { supabaseApprovalsRepository } from './approvals.repository.js';

export { supabaseApprovalsRepository } from './approvals.repository.js';

export async function listApprovals(
  query: ListApprovalsQueryDto,
  userId: string,
  workspaceId: string,
  repo: ApprovalsRepository = supabaseApprovalsRepository,
): Promise<ActionDraftRowDto[]> {
  return repo.list(query, userId, workspaceId);
}

export async function listApprovalsWithMeta(
  query: ListApprovalsQueryDto,
  userId: string,
  workspaceId: string,
  repo: ApprovalsRepository = supabaseApprovalsRepository,
): Promise<ApprovalsListWithMetaDto> {
  if (repo.listWithMeta !== undefined) {
    return repo.listWithMeta(query, userId, workspaceId);
  }

  const { limit, offset } = resolvePagination(query);
  const allRows = await repo.list({}, userId, workspaceId);
  const counts =
    repo.countByStatus !== undefined
      ? await repo.countByStatus(userId, workspaceId)
      : computeStatusCounts(allRows);
  const filtered = filterApprovalRowsInMemory(allRows, query);
  const paged = filtered.slice(offset, offset + limit);

  return {
    rows: paged,
    meta: {
      total: filtered.length,
      limit,
      offset,
      counts,
    },
  };
}

export async function findApprovalById(
  id: string,
  userId: string,
  workspaceId: string,
  repo: ApprovalsRepository = supabaseApprovalsRepository,
): Promise<ActionDraftRowDto> {
  const row = await repo.findById(id, userId, workspaceId);
  if (row === null) {
    throw new AppException(404, 'Approval draft not found');
  }
  return row;
}

export async function createApproval(
  input: CreateApprovalDto,
  userId: string,
  workspaceId: string,
  repo: ApprovalsRepository = supabaseApprovalsRepository,
): Promise<ActionDraftRowDto> {
  if (isGoogleWorkspaceActionType(input.action_type)) {
    throw new AppException(
      400,
      'Draf Google Workspace hanya dapat dibuat melalui alur agen Google Workspace.',
    );
  }
  if (isGoogleCalendarActionType(input.action_type)) {
    throw new AppException(
      400,
      'Draf Google Calendar hanya dapat dibuat melalui alur agen Google Calendar.',
    );
  }

  const sanitizedPayload: Record<string, unknown> = { ...input.payload };
  for (const htmlField of ['message_html', 'email_body_html'] as const) {
    const rawHtml = sanitizedPayload[htmlField];
    if (typeof rawHtml === 'string') {
      const cleaned = sanitizeEmailHtml(rawHtml);
      if (isEmptyRichHtml(cleaned)) {
        delete sanitizedPayload[htmlField];
      } else {
        sanitizedPayload[htmlField] = cleaned;
      }
    } else if (rawHtml !== undefined && rawHtml !== null) {
      delete sanitizedPayload[htmlField];
    }
  }

  const payloadValidation = validateStockActionPayload(input.action_type, sanitizedPayload);
  if (!payloadValidation.ok) {
    throw new AppException(400, payloadValidation.executorError);
  }

  if (
    input.contact_id !== undefined &&
    input.contact_id !== null &&
    repo.contactExists !== undefined
  ) {
    const owned = await repo.contactExists(input.contact_id, userId, workspaceId);
    if (!owned) {
      throw new AppException(404, 'Kontak tidak ditemukan pada workspace aktif.');
    }
  }

  if (
    input.context_file_id !== undefined &&
    input.context_file_id !== null &&
    repo.contextFileExists !== undefined
  ) {
    const owned = await repo.contextFileExists(input.context_file_id, userId, workspaceId);
    if (!owned) {
      throw new AppException(404, 'Berkas konteks tidak ditemukan pada workspace aktif.');
    }
  }

  return repo.create({ ...input, payload: sanitizedPayload }, userId, workspaceId);
}

export async function editApproval(
  id: string,
  input: EditApprovalDto,
  userId: string,
  workspaceId: string,
  repo: ApprovalsRepository = supabaseApprovalsRepository,
): Promise<ActionDraftRowDto> {
  const row = await findApprovalById(id, userId, workspaceId, repo);
  const conflict = new AppException(
    409,
    'Draf sudah berubah atau sudah diputuskan. Tutup draf ini, lalu buka lagi untuk melihat versi terbaru.',
  );
  if (row.status !== 'pending_review' || row.updated_at !== input.expected_updated_at) {
    throw conflict;
  }

  const { content, changedFields } = applyDraftEdit(row, input);
  if (changedFields.length === 0) {
    return row;
  }

  const updated = await repo.updatePendingContent(
    id,
    input.expected_updated_at,
    content,
    userId,
    workspaceId,
  );
  if (updated === null) {
    throw conflict;
  }

  await repo.recordAuditLog({
    user_id: userId,
    workspace_id: workspaceId,
    entity_type: 'action_draft',
    entity_id: id,
    event: 'approval_edited',
    metadata: {
      changed_fields: changedFields,
      previous: {
        title: row.title,
        summary: row.summary,
        total_amount: row.total_amount,
        payload: row.payload,
      },
    },
  });
  return updated;
}

export async function decideApproval(
  id: string,
  input: ApprovalDecisionDto,
  userId: string,
  workspaceId: string,
  repo: ApprovalsRepository = supabaseApprovalsRepository,
  jobQueue?: JobQueue,
): Promise<ActionDraftRowDto> {
  const nextStatus: 'approved' | 'rejected' =
    input.decision === 'approve' ? 'approved' : 'rejected';
  const reviewedAt = new Date().toISOString();
  const rawNote = input.decision_note?.trim() ?? '';
  const decisionNote = rawNote === '' ? null : rawNote;
  const rejectionReason = nextStatus === 'rejected' ? decisionNote : null;
  const permissionScope =
    nextStatus === 'approved' ? input.permission_scope : undefined;
  if (permissionScope === 'session' || permissionScope === 'always') {
    const existingForPolicy = await repo.findById(id, userId, workspaceId);
    if (existingForPolicy === null) {
      throw new AppException(404, 'Approval draft not found');
    }
    if (isManualOnlyExternalActionType(existingForPolicy.action_type)) {
      throw new AppException(
        400,
        'Aksi eksternal Google wajib disetujui secara manual setiap kali dan tidak dapat diizinkan otomatis.',
      );
    }
  }
  const auditEntry: AuditLogInputDto = {
    user_id: userId,
    workspace_id: workspaceId,
    entity_type: 'action_draft',
    entity_id: id,
    event: `approval_${nextStatus}`,
    metadata: {
      decision: input.decision,
      previous_status: 'pending_review',
      next_status: nextStatus,
      reviewed_at: reviewedAt,
      ...(decisionNote !== null ? { decision_note: decisionNote } : {}),
      ...(permissionScope !== undefined ? { permission_scope: permissionScope } : {}),
    },
  };

  const updated = await repo.decideWithOutbox(
    id,
    nextStatus,
    reviewedAt,
    userId,
    workspaceId,
    auditEntry,
    jobQueue,
    rejectionReason,
    permissionScope,
  );
  if (updated === null) {
    const existing = await repo.findById(id, userId, workspaceId);
    if (existing === null) {
      throw new AppException(404, 'Approval draft not found');
    }
    throw new AppException(
      409,
      `Approval draft cannot be decided from status "${existing.status}"`,
    );
  }

  return updated;
}

export async function retryFailedApproval(
  id: string,
  userId: string,
  workspaceId: string,
  repo: ApprovalsRepository = supabaseApprovalsRepository,
  jobQueue?: JobQueue,
): Promise<ActionDraftRowDto> {
  if (repo.retryFailedWithOutbox === undefined) {
    throw new AppException(500, 'Retry operation is not configured');
  }

  const reviewedAt = new Date().toISOString();
  const updated = await repo.retryFailedWithOutbox(
    id,
    reviewedAt,
    userId,
    workspaceId,
    jobQueue,
  );
  if (updated === null) {
    const existing = await repo.findById(id, userId, workspaceId);
    if (existing === null) {
      throw new AppException(404, 'Approval draft not found');
    }
    throw new AppException(
      409,
      `Approval draft cannot be retried from status "${existing.status}"`,
    );
  }

  return updated;
}

export async function deleteApproval(
  id: string,
  userId: string,
  workspaceId: string,
  repo: ApprovalsRepository = supabaseApprovalsRepository,
): Promise<void> {
  const deleted = await repo.deleteById(id, userId, workspaceId);
  if (deleted === null) {
    throw new AppException(404, 'Approval draft not found');
  }

  await repo.recordAuditLog({
    user_id: userId,
    workspace_id: workspaceId,
    entity_type: 'action_draft',
    entity_id: id,
    event: 'approval_deleted',
    metadata: { title: deleted.title },
  });
}
