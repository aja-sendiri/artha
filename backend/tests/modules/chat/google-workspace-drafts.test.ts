import { describe, expect, it } from 'bun:test';
import { AppException } from '../../../src/exceptions/app-exception.js';
import { isGoogleWorkspaceActionType } from '../../../src/modules/approvals/approvals.dto.js';
import type {
  ActionDraftRowDto,
  ApprovalsRepository,
} from '../../../src/modules/approvals/approvals.dto.js';
import { decideApproval } from '../../../src/modules/approvals/approvals.service.js';
import { createActionDraftTool } from '../../../src/modules/chat/tools/draft-tool.js';
import { createGoogleWorkspaceDraftTools } from '../../../src/modules/chat/tools/google-workspace-draft-tools.js';
import { GOOGLE_DOC_MIME, GOOGLE_SHEET_MIME } from '../../../src/lib/google-drive-api.js';
import { GoogleWorkspaceReconnectError } from '../../../src/lib/google-oauth.js';
import type { GoogleDriveFileRowDto } from '../../../src/modules/google-workspace/google-workspace.dto.js';

function makeDraftRow(overrides: Partial<ActionDraftRowDto> = {}): ActionDraftRowDto {
  return {
    id: 'draft-1',
    user_id: 'user-1',
    workspace_id: 'ws-1',
    contact_id: null,
    context_file_id: null,
    session_id: 'sess-1',
    message_id: 'msg-1',
    agent_run_id: 'run-1',
    action_type: 'google_sheet_append_rows',
    title: 'Tambah baris',
    summary: null,
    payload: { external_file_id: 'ext-1', range: 'Sheet1!A:B', rows: [['Kopi', 10]] },
    confidence_score: null,
    total_amount: null,
    status: 'pending_review',
    idempotency_key: 'run-1:tc-1',
    duplicate_warning: null,
    rejection_reason: null,
    execution_error: null,
    retry_count: 0,
    reviewed_at: null,
    executed_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

function makeApprovalsRepo(initial: ActionDraftRowDto | null = null): ApprovalsRepository {
  let stored = initial;
  return {
    async list() {
      return [];
    },
    async listWithMeta() {
      return {
        rows: [],
        meta: {
          total: 0,
          limit: 50,
          offset: 0,
          counts: {
            pending_review: 0,
            approved: 0,
            executing: 0,
            executed: 0,
            failed: 0,
            rejected: 0,
            total: 0,
          },
        },
      };
    },
    async findById() {
      return stored;
    },
    async findByIdempotencyKey() {
      return null;
    },
    async create(input) {
      stored = makeDraftRow({
        action_type: input.action_type,
        title: input.title,
        payload: input.payload,
        status: 'pending_review',
      });
      return stored;
    },
    async updatePending() {
      return stored;
    },
    async decideWithOutbox() {
      throw new Error('must not auto-approve Google Workspace actions');
    },
    async retryFailed() {
      return null;
    },
    async deleteById() {
      return true;
    },
    async recordAuditLog() {},
  };
}

describe('Google Workspace manual-only HITL guard', () => {
  it('recognizes all 5 Google Workspace action types', () => {
    expect(isGoogleWorkspaceActionType('google_sheet_create')).toBe(true);
    expect(isGoogleWorkspaceActionType('google_sheet_append_rows')).toBe(true);
    expect(isGoogleWorkspaceActionType('google_sheet_update_range')).toBe(true);
    expect(isGoogleWorkspaceActionType('google_doc_create')).toBe(true);
    expect(isGoogleWorkspaceActionType('google_doc_edit_text')).toBe(true);
    expect(isGoogleWorkspaceActionType('record_sale')).toBe(false);
  });

  it('rejects session/always permission_scope with 400 on decideApproval', async () => {
    const repo = makeApprovalsRepo(makeDraftRow());
    for (const scope of ['session', 'always'] as const) {
      await expect(
        decideApproval(
          'draft-1',
          { decision: 'approve', permission_scope: scope },
          'user-1',
          'ws-1',
          repo,
        ),
      ).rejects.toBeInstanceOf(AppException);
    }
  });

  it('blocks Google Workspace drafts from create_action_draft and keeps them pending_review in allow mode', async () => {
    const tool = createActionDraftTool({
      userId: 'user-1',
      workspaceId: 'ws-1',
      sessionId: 'sess-1',
      messageId: 'msg-1',
      runId: 'run-1',
      mode: 'allow',
      approvalsRepo: makeApprovalsRepo(),
      contactsRepo: { async existsForUser() { return true; } },
      policyRepo: { async isActionAllowed() { return true; } },
    });

    const blockedResult = await tool.execute?.(
      {
        action_type: 'google_sheet_append_rows',
        title: 'Tambah baris stok',
        payload: { external_file_id: 'ext-1', range: 'Sheet1!A:B', rows: [['Teh', 5]] },
      },
      { toolCallId: 'tc-1', messages: [] },
    );
    expect((blockedResult as { ok?: boolean }).ok).toBe(false);

    const gwTools = createGoogleWorkspaceDraftTools({
      userId: 'user-1',
      workspaceId: 'ws-1',
      sessionId: 'sess-1',
      messageId: 'msg-1',
      runId: 'run-1',
      mode: 'allow',
      approvalsRepo: makeApprovalsRepo(),
      connRepo: {
        async find() { return null; },
        async save() {},
        async updateSettings() { return null; },
        async markReconnectRequired() {},
        async remove() {},
      },
      filesRepo: {
        async list() { return []; },
        async findById() { return null; },
        async findByExternalId() { return null; },
        async findByContextFileId() { return null; },
        async upsert() { throw new Error('unused'); },
        async updateSyncState() { return null; },
        async deleteById() { return true; },
      },
    });
    const gwResult = await gwTools.draft_google_sheet_create.execute?.(
      { title: 'Rekap Allow Mode' },
      { toolCallId: 'tc-gw-allow', messages: [] },
    );
    expect((gwResult as { status?: string }).status).toBe('pending_review');
  });

  it('captures before_values when drafting google_sheet_update_range', async () => {
    let capturedPayload: Record<string, unknown> = {};
    const approvalsRepo = makeApprovalsRepo();
    approvalsRepo.create = async (input) => {
      capturedPayload = input.payload;
      return makeDraftRow({ action_type: input.action_type, payload: input.payload });
    };
    const linked: GoogleDriveFileRowDto = {
      id: 'gf-1',
      user_id: 'user-1',
      workspace_id: 'ws-1',
      context_file_id: null,
      external_file_id: 'sheet-ext-1',
      file_name: 'Rekap Stok',
      mime_type: GOOGLE_SHEET_MIME,
      web_view_link: 'https://docs.google.com/spreadsheets/d/1',
      remote_modified_at: null,
      sync_status: 'synced',
      last_synced_at: null,
      last_sync_error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const tools = createGoogleWorkspaceDraftTools({
      userId: 'user-1',
      workspaceId: 'ws-1',
      sessionId: 'sess-1',
      messageId: 'msg-1',
      runId: 'run-1',
      mode: 'manual',
      approvalsRepo,
      decryptToken: () => 'rt',
      connRepo: {
        async find() {
          return {
            email: 'a@b.com',
            refresh_token_encrypted: 'enc',
            granted_scopes: ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'],
            target_workspace_id: 'ws-1',
            needs_reconnect: false,
            last_error: null,
          };
        },
        async save() {},
        async updateSettings() { return null; },
        async markReconnectRequired() {},
        async remove() {},
      },
      filesRepo: {
        async list() { return [linked]; },
        async findById() { return linked; },
        async findByExternalId() { return linked; },
        async findByContextFileId() { return null; },
        async upsert() { return linked; },
        async updateSyncState() { return linked; },
        async deleteById() { return true; },
      },
      readClient: {
        async refreshAccessToken() { return 'at'; },
        async getSheetValues() { return { range: 'Sheet1!B2:B2', values: [[10]] }; },
        async getDocument() { return { documentId: 'd', title: 't', revisionId: 'r1', text: '' }; },
      },
    });

    await tools.draft_google_sheet_update_range.execute?.(
      {
        external_file_id: 'sheet-ext-1',
        range: 'Sheet1!B2:B2',
        values: [[25]],
      },
      { toolCallId: 'tc-2', messages: [] },
    );

    expect(capturedPayload.external_file_id).toBe('sheet-ext-1');
    expect(capturedPayload.before_values).toEqual([[10]]);
    expect(capturedPayload.values).toEqual([[25]]);
  });

  it('surfaces warning when token refresh fails during google_sheet_update_range draft', async () => {
    let capturedPayload: Record<string, unknown> = {};
    let capturedSummary: string | null = null;
    const approvalsRepo = makeApprovalsRepo();
    approvalsRepo.create = async (input) => {
      capturedPayload = input.payload;
      capturedSummary = input.summary;
      return makeDraftRow({
        action_type: input.action_type,
        summary: input.summary,
        payload: input.payload,
      });
    };
    const linked: GoogleDriveFileRowDto = {
      id: 'gf-1',
      user_id: 'user-1',
      workspace_id: 'ws-1',
      context_file_id: null,
      external_file_id: 'sheet-ext-1',
      file_name: 'Rekap Stok',
      mime_type: GOOGLE_SHEET_MIME,
      web_view_link: 'https://docs.google.com/spreadsheets/d/1',
      remote_modified_at: null,
      sync_status: 'synced',
      last_synced_at: null,
      last_sync_error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const tools = createGoogleWorkspaceDraftTools({
      userId: 'user-1',
      workspaceId: 'ws-1',
      sessionId: 'sess-1',
      messageId: 'msg-1',
      runId: 'run-1',
      mode: 'manual',
      approvalsRepo,
      decryptToken: () => 'rt',
      connRepo: {
        async find() {
          return {
            email: 'a@b.com',
            refresh_token_encrypted: 'enc',
            granted_scopes: ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'],
            target_workspace_id: 'ws-1',
            needs_reconnect: false,
            last_error: null,
          };
        },
        async save() {},
        async updateSettings() { return null; },
        async markReconnectRequired() {},
        async remove() {},
      },
      filesRepo: {
        async list() { return [linked]; },
        async findById() { return linked; },
        async findByExternalId() { return linked; },
        async findByContextFileId() { return null; },
        async upsert() { return linked; },
        async updateSyncState() { return linked; },
        async deleteById() { return true; },
      },
      readClient: {
        async refreshAccessToken() {
          throw new GoogleWorkspaceReconnectError();
        },
        async getSheetValues() { return { range: 'Sheet1!B2:B2', values: [[10]] }; },
        async getDocument() { return { documentId: 'd', title: 't', revisionId: 'r1', text: '' }; },
      },
    });

    const result = await tools.draft_google_sheet_update_range.execute?.(
      {
        external_file_id: 'sheet-ext-1',
        range: 'Sheet1!B2:B2',
        values: [[25]],
        summary: 'Perbarui stok teh',
      },
      { toolCallId: 'tc-3', messages: [] },
    ) as { ok?: boolean; status?: string; warning?: string; message?: string };

    expect(result.ok).toBe(true);
    expect(result.status).toBe('pending_review');
    expect(capturedPayload.before_values).toEqual([]);
    expect(capturedSummary).toContain('Perbarui stok teh');
    expect(capturedSummary).toContain('Koneksi Google Workspace terputus. Hubungkan ulang di Pengaturan > Integrasi.');
    expect(result.warning).toContain('Koneksi Google Workspace terputus. Hubungkan ulang di Pengaturan > Integrasi.');
    expect(result.message).toContain('Peringatan:');
  });

  it('surfaces warning when token refresh or read fails during google_doc_edit_text draft', async () => {
    let capturedPayload: Record<string, unknown> = {};
    let capturedSummary: string | null = null;
    const approvalsRepo = makeApprovalsRepo();
    approvalsRepo.create = async (input) => {
      capturedPayload = input.payload;
      capturedSummary = input.summary;
      return makeDraftRow({
        action_type: input.action_type,
        summary: input.summary,
        payload: input.payload,
      });
    };
    const linked: GoogleDriveFileRowDto = {
      id: 'gf-2',
      user_id: 'user-1',
      workspace_id: 'ws-1',
      context_file_id: null,
      external_file_id: 'doc-ext-1',
      file_name: 'SOP Toko',
      mime_type: GOOGLE_DOC_MIME,
      web_view_link: 'https://docs.google.com/document/d/1',
      remote_modified_at: null,
      sync_status: 'synced',
      last_synced_at: null,
      last_sync_error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const tools = createGoogleWorkspaceDraftTools({
      userId: 'user-1',
      workspaceId: 'ws-1',
      sessionId: 'sess-1',
      messageId: 'msg-1',
      runId: 'run-1',
      mode: 'manual',
      approvalsRepo,
      decryptToken: () => 'rt',
      connRepo: {
        async find() {
          return {
            email: 'a@b.com',
            refresh_token_encrypted: 'enc',
            granted_scopes: ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'],
            target_workspace_id: 'ws-1',
            needs_reconnect: false,
            last_error: null,
          };
        },
        async save() {},
        async updateSettings() { return null; },
        async markReconnectRequired() {},
        async remove() {},
      },
      filesRepo: {
        async list() { return [linked]; },
        async findById() { return linked; },
        async findByExternalId() { return linked; },
        async findByContextFileId() { return null; },
        async upsert() { return linked; },
        async updateSyncState() { return linked; },
        async deleteById() { return true; },
      },
      readClient: {
        async refreshAccessToken() { throw new Error('network error'); },
        async getSheetValues() { return { range: 'Sheet1!A1', values: [] }; },
        async getDocument() { return { documentId: 'd', title: 't', revisionId: 'r1', text: '' }; },
      },
    });

    const result = await tools.draft_google_doc_edit_text.execute?.(
      {
        external_file_id: 'doc-ext-1',
        edit_mode: 'append',
        text: 'Catatan tambahan',
      },
      { toolCallId: 'tc-4', messages: [] },
    ) as { ok?: boolean; status?: string; warning?: string; message?: string };

    expect(result.ok).toBe(true);
    expect(result.status).toBe('pending_review');
    expect(capturedPayload.revision_id).toBeNull();
    expect(capturedSummary).toContain('revision_id tidak dapat dimuat');
    expect(capturedSummary).toContain('Gagal menyegarkan token Google Workspace.');
    expect(result.warning).toContain('Gagal menyegarkan token Google Workspace.');
    expect(result.message).toContain('Peringatan:');
  });
});
