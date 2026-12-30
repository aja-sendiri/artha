import type { JobQueue } from '../../jobs/job-queue.dto.js';

export type ApprovalStatus =
  | 'pending_review'
  | 'approved'
  | 'executing'
  | 'rejected'
  | 'executed'
  | 'failed';

export type ApprovalActionType =
  | 'record_purchase'
  | 'record_sale'
  | 'stock_adjustment'
  | 'purchase_order_draft'
  | 'invoice_draft'
  | 'followup_message'
  | 'google_sheet_create'
  | 'google_sheet_append_rows'
  | 'google_sheet_update_range'
  | 'google_doc_create'
  | 'google_doc_edit_text'
  | 'google_calendar_event_create'
  | 'google_calendar_event_update';

export const GOOGLE_WORKSPACE_ACTION_TYPES: readonly ApprovalActionType[] = [
  'google_sheet_create',
  'google_sheet_append_rows',
  'google_sheet_update_range',
  'google_doc_create',
  'google_doc_edit_text',
];

export const GOOGLE_CALENDAR_ACTION_TYPES: readonly ApprovalActionType[] = [
  'google_calendar_event_create',
  'google_calendar_event_update',
];

const GOOGLE_WORKSPACE_ACTION_TYPE_SET = new Set<string>(GOOGLE_WORKSPACE_ACTION_TYPES);
const GOOGLE_CALENDAR_ACTION_TYPE_SET = new Set<string>(GOOGLE_CALENDAR_ACTION_TYPES);

export function isGoogleWorkspaceActionType(actionType: string): boolean {
  return GOOGLE_WORKSPACE_ACTION_TYPE_SET.has(actionType);
}

export function isGoogleCalendarActionType(actionType: string): boolean {
  return GOOGLE_CALENDAR_ACTION_TYPE_SET.has(actionType);
}

export function isManualOnlyExternalActionType(actionType: string): boolean {
  return (
    GOOGLE_WORKSPACE_ACTION_TYPE_SET.has(actionType) ||
    GOOGLE_CALENDAR_ACTION_TYPE_SET.has(actionType)
  );
}

export type ApprovalDecisionType = 'approve' | 'reject';

export type ApprovalPermissionScope = 'once' | 'session' | 'always';

export type ApprovalRiskLevel = 'low' | 'medium' | 'high';

export interface ApprovalStatusCountsDto {
  readonly pending_review: number;
  readonly approved: number;
  readonly executing: number;
  readonly executed: number;
  readonly failed: number;
  readonly rejected: number;
  readonly total: number;
}

export interface ApprovalsListMetaDto {
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
  readonly counts: ApprovalStatusCountsDto;
}

export interface ApprovalsListWithMetaDto {
  readonly rows: ActionDraftRowDto[];
  readonly meta: ApprovalsListMetaDto;
}

export interface ApprovalDetailItemDto {
  readonly label: string;
  readonly value: string;
  readonly mono?: boolean | undefined;
  readonly fullWidth?: boolean | undefined;
}

export interface ApprovalIdParamDto {
  readonly id: string;
}

export interface ListApprovalsQueryDto {
  readonly status?: ApprovalStatus | undefined;
  readonly action_type?: ApprovalActionType | undefined;
  readonly q?: string | undefined;
  readonly limit?: number | undefined;
  readonly offset?: number | undefined;
}

export interface CreateApprovalDto {
  readonly action_type: ApprovalActionType;
  readonly title: string;
  readonly summary: string | null;
  readonly payload: Record<string, unknown>;
  readonly confidence_score: number | null;
  readonly total_amount: number | null;
  readonly idempotency_key: string;
  readonly duplicate_warning: string | null;
  readonly contact_id?: string | null | undefined;
  readonly context_file_id?: string | null | undefined;
  readonly session_id?: string | null | undefined;
  readonly message_id?: string | null | undefined;
  readonly agent_run_id?: string | null | undefined;
}

export interface ApprovalDecisionDto {
  readonly decision: ApprovalDecisionType;
  readonly decision_note?: string | null | undefined;
  readonly permission_scope?: ApprovalPermissionScope | undefined;
}

export interface EditApprovalItemDto {
  readonly index: number;
  readonly name?: string | undefined;
  readonly qty?: number | undefined;
  readonly unit_price?: number | null | undefined;
  readonly reason?: string | null | undefined;
}

export interface EditApprovalDto {
  readonly expected_updated_at: string;
  readonly title?: string | undefined;
  readonly summary?: string | null | undefined;
  readonly total_amount?: number | null | undefined;
  readonly reference_no?: string | null | undefined;
  readonly due_date?: string | null | undefined;
  readonly message?: string | undefined;
  readonly message_html?: string | null | undefined;
  readonly email_subject?: string | null | undefined;
  readonly email_body?: string | null | undefined;
  readonly email_body_html?: string | null | undefined;
  readonly items?: readonly EditApprovalItemDto[] | undefined;
  readonly removed_items?: readonly number[] | undefined;
}

export interface ApprovalDraftContentDto {
  readonly title: string;
  readonly summary: string | null;
  readonly payload: Record<string, unknown>;
  readonly total_amount: number | null;
}

export interface ActionDraftRowDto {
  readonly id: string;
  readonly user_id: string;
  readonly workspace_id: string;
  readonly action_type: ApprovalActionType;
  readonly title: string;
  readonly summary: string | null;
  readonly payload: Record<string, unknown>;
  readonly confidence_score: number | string | null;
  readonly total_amount: number | string | null;
  readonly status: ApprovalStatus;
  readonly idempotency_key: string;
  readonly duplicate_warning: string | null;
  readonly reviewed_at: string | null;
  readonly executed_at: string | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly rejection_reason?: string | null | undefined;
  readonly execution_error?: string | null | undefined;
  readonly retry_count?: number | undefined;
  readonly contact_id?: string | null | undefined;
  readonly context_file_id?: string | null | undefined;
  readonly session_id?: string | null | undefined;
  readonly message_id?: string | null | undefined;
  readonly agent_run_id?: string | null | undefined;
}

export interface AuditLogInputDto {
  readonly user_id: string;
  readonly workspace_id: string;
  readonly entity_type: string;
  readonly entity_id: string;
  readonly event: string;
  readonly metadata: Record<string, unknown>;
}

export interface ApprovalsRepository {
  list(
    query: ListApprovalsQueryDto,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto[]>;
  listWithMeta?(
    query: ListApprovalsQueryDto,
    userId: string,
    workspaceId: string,
  ): Promise<ApprovalsListWithMetaDto>;
  countByStatus?(
    userId: string,
    workspaceId: string,
  ): Promise<ApprovalStatusCountsDto>;
  findById(
    id: string,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto | null>;
  findByIdempotencyKey(
    idempotencyKey: string,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto | null>;
  contactExists?(
    contactId: string,
    userId: string,
    workspaceId: string,
  ): Promise<boolean>;
  contextFileExists?(
    contextFileId: string,
    userId: string,
    workspaceId: string,
  ): Promise<boolean>;
  create(
    input: CreateApprovalDto,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto>;
  notifyPendingReview?(draft: ActionDraftRowDto): Promise<void>;
  updatePendingContent(
    id: string,
    expectedUpdatedAt: string,
    content: ApprovalDraftContentDto,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto | null>;
  transitionStatus(
    id: string,
    expectedStatus: ApprovalStatus,
    nextStatus: ApprovalStatus,
    reviewedAt: string,
    userId: string,
    workspaceId: string,
  ): Promise<ActionDraftRowDto | null>;
  decideWithOutbox(
    id: string,
    nextStatus: 'approved' | 'rejected',
    reviewedAt: string,
    userId: string,
    workspaceId: string,
    auditEntry: AuditLogInputDto,
    jobQueue?: JobQueue,
    rejectionReason?: string | null,
    permissionScope?: ApprovalPermissionScope,
  ): Promise<ActionDraftRowDto | null>;
  retryFailedWithOutbox?(
    id: string,
    reviewedAt: string,
    userId: string,
    workspaceId: string,
    jobQueue?: JobQueue,
  ): Promise<ActionDraftRowDto | null>;
  deleteById(
    id: string,
    userId: string,
    workspaceId: string,
  ): Promise<{ readonly title: string } | null>;
  recordAuditLog(entry: AuditLogInputDto): Promise<void>;
}
