import { notifyPendingApprovalViaTelegram } from '../../jobs/handlers/telegram-approval-notifier.js';
import { AppException } from '../../exceptions/app-exception.js';
import { isUniqueViolation } from '../../lib/db-helpers.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import type {
  ActionDraftRowDto,
  ApprovalDraftContentDto,
  ApprovalStatus,
  ApprovalsRepository,
  AuditLogInputDto,
  CreateApprovalDto,
  ListApprovalsQueryDto,
} from './approvals.dto.js';
import {
  ACTION_DRAFT_COLUMNS,
  parseActionDraftRow,
  parseActionDraftRows,
  throwSanitizedApprovalsDbError,
} from './approvals.mapper.js';
import {
  buildApprovalsSearchOrFilter,
  countApprovalsByStatusFromSupabase,
  listApprovalsWithMetaFromSupabase,
} from './approvals.queries.js';
import {
  decideApprovalWithOutbox,
  retryFailedApprovalWithOutbox,
} from './approvals.transactions.js';

export { throwSanitizedApprovalsDbError } from './approvals.mapper.js';

const PENDING_REVIEW_TITLE = 'Draf menunggu persetujuan';

export const supabaseApprovalsRepository: ApprovalsRepository = {
  async list(
    query: ListApprovalsQueryDto,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto[]> {
    const supabase = getSupabaseAdmin();
    let builder = supabase
      .from('action_drafts')
      .select(ACTION_DRAFT_COLUMNS)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false });

    if (query.status !== undefined) {
      builder = builder.eq('status', query.status);
    }
    if (query.action_type !== undefined) {
      builder = builder.eq('action_type', query.action_type);
    }
    if (query.q !== undefined) {
      const orFilter = buildApprovalsSearchOrFilter(query.q);
      if (orFilter !== null) {
        builder = builder.or(orFilter);
      }
    }
    if (query.limit !== undefined && Number.isFinite(query.limit)) {
      const bounded = Math.min(Math.max(1, Math.trunc(query.limit)), 200);
      builder = builder.limit(bounded);
    }

    const { data, error } = await builder;
    if (error !== null) {
      throwSanitizedApprovalsDbError('list', error);
    }

    return parseActionDraftRows(data ?? []);
  },

  listWithMeta: listApprovalsWithMetaFromSupabase,

  countByStatus: countApprovalsByStatusFromSupabase,

  async findById(
    id: string,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto | null> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('action_drafts')
      .select(ACTION_DRAFT_COLUMNS)
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedApprovalsDbError('findById', error);
    }

    return data === null ? null : parseActionDraftRow(data);
  },

  async findByIdempotencyKey(
    idempotencyKey: string,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto | null> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('action_drafts')
      .select(ACTION_DRAFT_COLUMNS)
      .eq('idempotency_key', idempotencyKey)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedApprovalsDbError('findByIdempotencyKey', error);
    }

    return data === null ? null : parseActionDraftRow(data);
  },

  async contactExists(
    contactId: string,
    userId: string,
    workspaceId: string,
  ): Promise<boolean> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('contacts')
      .select('id')
      .eq('id', contactId)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedApprovalsDbError('contactExists', error);
    }
    return data !== null;
  },

  async contextFileExists(
    contextFileId: string,
    userId: string,
    workspaceId: string,
  ): Promise<boolean> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('context_files')
      .select('id')
      .eq('id', contextFileId)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedApprovalsDbError('contextFileExists', error);
    }
    return data !== null;
  },

  async create(
    input: CreateApprovalDto,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto> {
    const supabase = getSupabaseAdmin();
    const insertRow: Record<string, unknown> = {
      user_id: userId,
      workspace_id: workspaceId,
      action_type: input.action_type,
      title: input.title,
      summary: input.summary,
      payload: input.payload,
      confidence_score: input.confidence_score,
      total_amount: input.total_amount,
      status: 'pending_review',
      idempotency_key: input.idempotency_key,
      duplicate_warning: input.duplicate_warning,
    };

    if (input.contact_id !== undefined) {
      insertRow.contact_id = input.contact_id;
    }
    if (input.context_file_id !== undefined) {
      insertRow.context_file_id = input.context_file_id;
    }
    if (input.session_id !== undefined) {
      insertRow.session_id = input.session_id;
    }
    if (input.message_id !== undefined) {
      insertRow.message_id = input.message_id;
    }
    if (input.agent_run_id !== undefined) {
      insertRow.agent_run_id = input.agent_run_id;
    }

    const { data, error } = await supabase
      .from('action_drafts')
      .insert(insertRow)
      .select(ACTION_DRAFT_COLUMNS)
      .single();

    if (error !== null) {
      if (isUniqueViolation(error)) {
        throw new AppException(409, 'Duplicate approval draft (idempotency_key already exists)');
      }
      throwSanitizedApprovalsDbError('create', error);
    }

    return parseActionDraftRow(data);
  },

  async notifyPendingReview(draft: ActionDraftRowDto): Promise<void> {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('notifications').insert({
      user_id: draft.user_id,
      workspace_id: draft.workspace_id,
      action_draft_id: draft.id,
      channel: 'in_app',
      title: PENDING_REVIEW_TITLE,
      body: `Periksa draf "${draft.title}", lalu setujui atau tolak.`,
    });
    if (error !== null) {
      console.error('Failed to write pending review notification:', error.message);
    }
    void notifyPendingApprovalViaTelegram(draft);
  },

  async updatePendingContent(
    id: string,
    expectedUpdatedAt: string,
    content: ApprovalDraftContentDto,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto | null> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('action_drafts')
      .update(content)
      .eq('id', id)
      .eq('status', 'pending_review')
      .eq('updated_at', expectedUpdatedAt)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .select(ACTION_DRAFT_COLUMNS)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedApprovalsDbError('updatePendingContent', error);
    }

    return data === null ? null : parseActionDraftRow(data);
  },

  async transitionStatus(
    id: string,
    expectedStatus: ApprovalStatus,
    nextStatus: ApprovalStatus,
    reviewedAt: string,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto | null> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('action_drafts')
      .update({ status: nextStatus, reviewed_at: reviewedAt })
      .eq('id', id)
      .eq('status', expectedStatus)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .select(ACTION_DRAFT_COLUMNS)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedApprovalsDbError('transitionStatus', error);
    }

    return data === null ? null : parseActionDraftRow(data);
  },

  decideWithOutbox: decideApprovalWithOutbox,

  retryFailedWithOutbox: retryFailedApprovalWithOutbox,

  async deleteById(id, userId, workspaceId) {
    const supabase = getSupabaseAdmin();
    const { data: existing, error: findError } = await supabase
      .from('action_drafts')
      .select('status')
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();
    if (findError !== null) {
      throwSanitizedApprovalsDbError('deleteById', findError);
    }
    if (existing === null) {
      return null;
    }
    if (existing.status !== 'pending_review' && existing.status !== 'rejected') {
      throw new AppException(
        409,
        `Draf dengan status "${String(existing.status)}" tidak dapat dihapus.`,
      );
    }

    const { error: notificationError } = await supabase
      .from('notifications')
      .delete()
      .eq('action_draft_id', id)
      .eq('title', PENDING_REVIEW_TITLE)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId);
    if (notificationError !== null) {
      throwSanitizedApprovalsDbError('deleteById', notificationError);
    }

    const { data, error } = await supabase
      .from('action_drafts')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .in('status', ['pending_review', 'rejected'])
      .select('title')
      .maybeSingle();

    if (error !== null) {
      throwSanitizedApprovalsDbError('deleteById', error);
    }

    return data === null ? null : { title: String(data.title) };
  },

  async recordAuditLog(entry: AuditLogInputDto): Promise<void> {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('audit_logs').insert(entry);
    if (error !== null) {
      console.error('Failed to write audit log:', error.message);
    }
  },
};
