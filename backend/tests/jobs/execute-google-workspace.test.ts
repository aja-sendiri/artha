import { describe, expect, it } from 'bun:test';
import { executeGoogleWorkspaceDraftAction } from '../../src/jobs/handlers/execute-google-workspace.js';
import type { ExecutableDraftRow } from '../../src/jobs/handlers/execute-approval.dto.js';
import { GoogleDocRevisionConflictError } from '../../src/lib/google-docs-api.js';
import { GOOGLE_DOC_MIME, GOOGLE_SHEET_MIME } from '../../src/lib/google-drive-api.js';
import { DRIVE_FILE_SCOPE } from '../../src/lib/google-oauth.js';
import type { GoogleDriveFileRowDto } from '../../src/modules/google-workspace/google-workspace.dto.js';

const LINKED: GoogleDriveFileRowDto = {
  id: 'gf-1',
  user_id: 'u1',
  workspace_id: 'w1',
  context_file_id: 'ctx-1',
  external_file_id: 'sheet-orig',
  file_name: 'Rekap Stok',
  mime_type: GOOGLE_SHEET_MIME,
  web_view_link: 'https://docs.google.com/spreadsheets/d/sheet-orig',
  remote_modified_at: null,
  sync_status: 'synced',
  last_synced_at: null,
  last_sync_error: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

function makeDraft(
  actionType: ExecutableDraftRow['action_type'],
  payload: Record<string, unknown>,
): ExecutableDraftRow {
  return {
    id: 'd1',
    user_id: 'u1',
    workspace_id: 'w1',
    contact_id: null,
    context_file_id: null,
    action_type: actionType,
    title: 'Test',
    summary: null,
    payload,
    total_amount: null,
    status: 'executing',
    retry_count: 0,
  };
}

describe('executeGoogleWorkspaceDraftAction', () => {
  it('updates original Google Sheet and queues snapshot re-sync', async () => {
    let targetSpreadsheetId = '';
    let syncQueuedFor = '';
    const result = await executeGoogleWorkspaceDraftAction(
      makeDraft('google_sheet_update_range', {
        external_file_id: 'sheet-orig',
        range: 'Sheet1!B2:B2',
        values: [[42]],
      }),
      'u1',
      'w1',
      {
        decryptToken: () => 'rt',
        connRepo: {
          async find() {
            return {
              email: 'a@b.com',
              refresh_token_encrypted: 'enc',
              granted_scopes: ['openid', 'email', DRIVE_FILE_SCOPE],
              target_workspace_id: 'w1',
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
          async list() { return [LINKED]; },
          async findById() { return LINKED; },
          async findByExternalId() { return LINKED; },
          async findByContextFileId() { return null; },
          async upsert() { return LINKED; },
          async updateSyncState() { return LINKED; },
          async deleteById() { return true; },
        },
        syncQueue: {
          async enqueueSyncGoogleFile(payload) {
            syncQueuedFor = payload.google_drive_file_id;
            return { alreadyQueued: false, job: {} as never };
          },
        },
        client: {
          async refreshAccessToken() { return 'at'; },
          async createSpreadsheet() { throw new Error('unused'); },
          async appendSheetRows() { throw new Error('unused'); },
          async updateSheetRange(_token, id) {
            targetSpreadsheetId = id;
            return { spreadsheetId: id, updatedRange: 'Sheet1!B2:B2', updatedRows: 1, updatedCells: 1 };
          },
          async createDocument() { throw new Error('unused'); },
          async batchUpdateDocument() {},
        },
      },
    );

    expect(targetSpreadsheetId).toBe('sheet-orig');
    expect(syncQueuedFor).toBe('gf-1');
    expect(result.externalFileId).toBe('sheet-orig');
  });

  it('surfaces revision conflict cleanly when editing Google Docs', async () => {
    await expect(
      executeGoogleWorkspaceDraftAction(
        makeDraft('google_doc_edit_text', {
          external_file_id: 'doc-1',
          edit_mode: 'append',
          text: 'Catatan baru',
          revision_id: 'rev-stale',
        }),
        'u1',
        'w1',
        {
          decryptToken: () => 'rt',
          connRepo: {
            async find() {
              return {
                email: 'a@b.com',
                refresh_token_encrypted: 'enc',
                granted_scopes: ['openid', 'email', DRIVE_FILE_SCOPE],
                target_workspace_id: 'w1',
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
            async list() { return []; },
            async findById() { return null; },
            async findByExternalId() {
              return { ...LINKED, external_file_id: 'doc-1', mime_type: GOOGLE_DOC_MIME };
            },
            async findByContextFileId() { return null; },
            async upsert() { return LINKED; },
            async updateSyncState() { return null; },
            async deleteById() { return true; },
          },
          client: {
            async refreshAccessToken() { return 'at'; },
            async createSpreadsheet() { throw new Error('unused'); },
            async appendSheetRows() { throw new Error('unused'); },
            async updateSheetRange() { throw new Error('unused'); },
            async createDocument() { throw new Error('unused'); },
            async batchUpdateDocument() {
              throw new GoogleDocRevisionConflictError();
            },
          },
        },
      ),
    ).rejects.toThrow('berubah sejak draf dibuat');
  });

  it('auto-links newly created Google Sheet and queues sync', async () => {
    let upsertedExternalId = '';
    let queuedFor = '';
    const result = await executeGoogleWorkspaceDraftAction(
      makeDraft('google_sheet_create', {
        title: 'Kas Desember',
        sheet_title: 'Ringkasan',
        initial_rows: [['Tanggal', 'Masuk']],
      }),
      'u1',
      'w1',
      {
        decryptToken: () => 'rt',
        connRepo: {
          async find() {
            return {
              email: 'a@b.com',
              refresh_token_encrypted: 'enc',
              granted_scopes: ['openid', 'email', DRIVE_FILE_SCOPE],
              target_workspace_id: 'w1',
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
          async list() { return []; },
          async findById() { return null; },
          async findByExternalId() {
            return { ...LINKED, external_file_id: 'doc-1', mime_type: GOOGLE_DOC_MIME };
          },
          async findByContextFileId() { return null; },
          async upsert(input) {
            upsertedExternalId = input.external_file_id;
            return { ...LINKED, id: 'gf-new', external_file_id: input.external_file_id };
          },
          async updateSyncState() { return null; },
          async deleteById() { return true; },
        },
        syncQueue: {
          async enqueueSyncGoogleFile(payload) {
            queuedFor = payload.google_drive_file_id;
            return { alreadyQueued: false, job: {} as never };
          },
        },
        client: {
          async refreshAccessToken() { return 'at'; },
          async createSpreadsheet(_token, title) {
            return {
              spreadsheetId: 'sheet-created-1',
              spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/sheet-created-1',
              title,
              sheets: [{ sheetId: 0, title: 'Ringkasan', rowCount: 1000, columnCount: 26 }],
            };
          },
          async appendSheetRows() { throw new Error('unused'); },
          async updateSheetRange() { throw new Error('unused'); },
          async createDocument() { throw new Error('unused'); },
          async batchUpdateDocument() {},
        },
      },
    );

    expect(result.externalFileId).toBe('sheet-created-1');
    expect(upsertedExternalId).toBe('sheet-created-1');
    expect(queuedFor).toBe('gf-new');
  });

  it('sends replaceAllText when google_doc_edit_text uses replace mode', async () => {
    let capturedRequest: unknown = null;
    await executeGoogleWorkspaceDraftAction(
      makeDraft('google_doc_edit_text', {
        external_file_id: 'doc-1',
        edit_mode: 'replace',
        find_text: 'Rp10.000',
        text: 'Rp12.000',
        match_case: true,
        revision_id: 'rev-1',
      }),
      'u1',
      'w1',
      {
        decryptToken: () => 'rt',
        connRepo: {
          async find() {
            return {
              email: 'a@b.com',
              refresh_token_encrypted: 'enc',
              granted_scopes: ['openid', 'email', DRIVE_FILE_SCOPE],
              target_workspace_id: 'w1',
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
          async list() { return []; },
          async findById() { return null; },
          async findByExternalId() {
            return { ...LINKED, external_file_id: 'doc-1', mime_type: GOOGLE_DOC_MIME };
          },
          async findByContextFileId() { return null; },
          async upsert() { return LINKED; },
          async updateSyncState() { return null; },
          async deleteById() { return true; },
        },
        client: {
          async refreshAccessToken() { return 'at'; },
          async createSpreadsheet() { throw new Error('unused'); },
          async appendSheetRows() { throw new Error('unused'); },
          async updateSheetRange() { throw new Error('unused'); },
          async createDocument() { throw new Error('unused'); },
          async batchUpdateDocument(_token, _id, requests) {
            capturedRequest = requests[0];
          },
        },
      },
    );

    expect(capturedRequest).toEqual({
      replaceAllText: {
        containsText: { text: 'Rp10.000', matchCase: true },
        replaceText: 'Rp12.000',
      },
    });
  });

  it('refuses remote write when external file is no longer linked in active workspace', async () => {
    let remoteCalled = false;
    await expect(
      executeGoogleWorkspaceDraftAction(
        makeDraft('google_sheet_append_rows', {
          external_file_id: 'sheet-unlinked',
          range: 'Sheet1!A1:B1',
          rows: [['Kopi', 5]],
        }),
        'u1',
        'w1',
        {
          decryptToken: () => 'rt',
          connRepo: {
            async find() {
              return {
                email: 'a@b.com',
                refresh_token_encrypted: 'enc',
                granted_scopes: ['openid', 'email', DRIVE_FILE_SCOPE],
                target_workspace_id: 'w1',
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
            async list() { return []; },
            async findById() { return null; },
            async findByExternalId() { return null; },
            async findByContextFileId() { return null; },
            async upsert() { return LINKED; },
            async updateSyncState() { return null; },
            async deleteById() { return true; },
          },
          client: {
            async refreshAccessToken() { return 'at'; },
            async createSpreadsheet() { throw new Error('unused'); },
            async appendSheetRows() {
              remoteCalled = true;
              return { spreadsheetId: 'sheet-unlinked', updatedRange: 'A1', updatedRows: 1, updatedCells: 2 };
            },
            async updateSheetRange() { throw new Error('unused'); },
            async createDocument() { throw new Error('unused'); },
            async batchUpdateDocument() {},
          },
        },
      ),
    ).rejects.toThrow('tidak tertaut');
    expect(remoteCalled).toBe(false);
  });

  it('rejects whitespace-only find_text on replace mode', async () => {
    await expect(
      executeGoogleWorkspaceDraftAction(
        makeDraft('google_doc_edit_text', {
          external_file_id: 'doc-1',
          edit_mode: 'replace',
          find_text: '   ',
          text: 'Baru',
        }),
        'u1',
        'w1',
        {
          decryptToken: () => 'rt',
          connRepo: {
            async find() {
              return {
                email: 'a@b.com',
                refresh_token_encrypted: 'enc',
                granted_scopes: ['openid', 'email', DRIVE_FILE_SCOPE],
                target_workspace_id: 'w1',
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
            async list() { return []; },
            async findById() { return null; },
            async findByExternalId() {
              return { ...LINKED, external_file_id: 'doc-1', mime_type: GOOGLE_DOC_MIME };
            },
            async findByContextFileId() { return null; },
            async upsert() { return LINKED; },
            async updateSyncState() { return null; },
            async deleteById() { return true; },
          },
          client: {
            async refreshAccessToken() { return 'at'; },
            async createSpreadsheet() { throw new Error('unused'); },
            async appendSheetRows() { throw new Error('unused'); },
            async updateSheetRange() { throw new Error('unused'); },
            async createDocument() { throw new Error('unused'); },
            async batchUpdateDocument() {},
          },
        },
      ),
    ).rejects.toThrow('find_text');
  });
});
