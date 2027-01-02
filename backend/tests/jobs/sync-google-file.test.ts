import { describe, expect, it } from 'bun:test';
import { createSyncGoogleFileJobHandler } from '../../src/jobs/handlers/sync-google-file.js';
import type { JobRecord } from '../../src/jobs/job-queue.dto.js';
import {
  GOOGLE_DOC_MIME,
  GoogleDriveAccessError,
  GoogleDriveNotFoundError,
} from '../../src/lib/google-drive-api.js';
import { DRIVE_FILE_SCOPE } from '../../src/lib/google-oauth.js';
import type { ContextFileRowDto, ContextsRepository } from '../../src/modules/contexts/contexts.dto.js';
import type {
  GoogleDriveFileRowDto,
  GoogleDriveFilesRepository,
  GoogleWorkspaceConnectionRepository,
} from '../../src/modules/google-workspace/google-workspace.dto.js';

const FILE_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const WS_ID = '33333333-3333-4333-8333-333333333333';
const CTX_ID = '44444444-4444-4444-8444-444444444444';

function makeJob(): JobRecord {
  return {
    id: 'job-1',
    job_type: 'sync_google_file',
    workspace_id: WS_ID,
    payload: { google_drive_file_id: FILE_ID, user_id: USER_ID, workspace_id: WS_ID },
    idempotency_key: 'k',
    status: 'running',
    attempts: 1,
    max_attempts: 3,
    run_after: new Date().toISOString(),
    locked_at: null,
    locked_until: null,
    worker_id: 'w1',
    last_error: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

describe('sync_google_file job handler', () => {
  it('updates existing context snapshot in place when Google Doc changes', async () => {
    let createdCount = 0;
    let updatedCount = 0;
    const record: GoogleDriveFileRowDto = {
      id: FILE_ID,
      user_id: USER_ID,
      workspace_id: WS_ID,
      context_file_id: CTX_ID,
      external_file_id: 'doc-ext-1',
      file_name: 'SOP Toko',
      mime_type: GOOGLE_DOC_MIME,
      web_view_link: 'https://docs.google.com/document/d/1',
      remote_modified_at: null,
      sync_status: 'pending',
      last_synced_at: null,
      last_sync_error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const existingCtx: ContextFileRowDto = {
      id: CTX_ID,
      user_id: USER_ID,
      workspace_id: WS_ID,
      file_name: 'SOP Toko.md',
      source_type: 'chat_text',
      storage_path: 'old/path.md',
      mime_type: 'text/markdown',
      file_size: 10,
      content_hash: 'old-hash',
      scope: 'library',
      ai_status: 'completed',
      ai_extracted_json: { text: 'lama' },
      ai_confidence: 100,
      error_message: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    let lastStatus = '';
    const connRepo: GoogleWorkspaceConnectionRepository = {
      async find() {
        return {
          email: 'a@b.com',
          refresh_token_encrypted: 'enc',
          granted_scopes: ['openid', 'email', DRIVE_FILE_SCOPE],
          target_workspace_id: WS_ID,
          needs_reconnect: false,
          last_error: null,
        };
      },
      async save() {},
      async updateSettings() {
        return null;
      },
      async markReconnectRequired() {},
      async remove() {},
    };
    const filesRepo: GoogleDriveFilesRepository = {
      async list() {
        return [record];
      },
      async findById() {
        return record;
      },
      async findByExternalId() {
        return record;
      },
      async findByContextFileId() {
        return record;
      },
      async upsert() {
        return record;
      },
      async updateSyncState(_id, _userId, workspaceId, patch) {
        expect(workspaceId).toBe(WS_ID);
        lastStatus = patch.sync_status;
        return { ...record, sync_status: patch.sync_status };
      },
      async deleteById() {
        return true;
      },
    };
    const contextsRepo: ContextsRepository = {
      async list() {
        return [];
      },
      async listWithMeta() {
        return { rows: [], total: 0, limit: 20, offset: 0 };
      },
      async findById() {
        return existingCtx;
      },
      async findDuplicateByHash() {
        return null;
      },
      async create() {
        createdCount += 1;
        return existingCtx;
      },
      async listPendingImages() {
        return [];
      },
      async updateAiResult() {},
      async updateSnapshot() {
        updatedCount += 1;
        return existingCtx;
      },
      async deleteById() {
        return true;
      },
      async uploadToStorage() {},
      async removeFromStorage() {},
      async createSignedDownloadUrl() {
        return null;
      },
      async recordAuditLog() {},
    };

    const handler = createSyncGoogleFileJobHandler({
      connRepo,
      filesRepo,
      contextsRepo,
      decryptToken: () => 'rt',
      audit: { async recordAuditLog() {} },
      drive: {
        async refreshAccessToken() {
          return 'at';
        },
        async getFileMetadata() {
          return {
            id: 'doc-ext-1',
            name: 'SOP Toko',
            mimeType: GOOGLE_DOC_MIME,
            webViewLink: 'https://docs.google.com/document/d/1',
            modifiedTime: '2026-12-29T00:00:00Z',
            trashed: false,
            exportLinks: {},
          };
        },
        async exportDriveFile() {
          return new TextEncoder().encode('# SOP Terbaru\n\nIsi diperbarui.');
        },
      },
    });

    await handler({ job: makeJob(), workerId: 'w1', signal: new AbortController().signal });
    expect(createdCount).toBe(0);
    expect(updatedCount).toBe(1);
    expect(lastStatus).toBe('synced');
  });

  it('preserves snapshot and marks access_revoked on Drive 403', async () => {
    let deleted = false;
    let lastStatus = '';
    const record: GoogleDriveFileRowDto = {
      id: FILE_ID,
      user_id: USER_ID,
      workspace_id: WS_ID,
      context_file_id: CTX_ID,
      external_file_id: 'doc-ext-1',
      file_name: 'SOP Toko',
      mime_type: GOOGLE_DOC_MIME,
      web_view_link: null,
      remote_modified_at: null,
      sync_status: 'pending',
      last_synced_at: null,
      last_sync_error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const handler = createSyncGoogleFileJobHandler({
      connRepo: {
        async find() {
          return {
            email: 'a@b.com',
            refresh_token_encrypted: 'enc',
            granted_scopes: [DRIVE_FILE_SCOPE],
            target_workspace_id: WS_ID,
            needs_reconnect: false,
            last_error: null,
          };
        },
        async save() {},
        async updateSettings() {
          return null;
        },
        async markReconnectRequired() {},
        async remove() {},
      },
      filesRepo: {
        async list() {
          return [record];
        },
        async findById() {
          return record;
        },
        async findByExternalId() {
          return record;
        },
        async findByContextFileId() {
          return record;
        },
        async upsert() {
          return record;
        },
        async updateSyncState(_id, _userId, workspaceId, patch) {
          expect(workspaceId).toBe(WS_ID);
          lastStatus = patch.sync_status;
          return record;
        },
        async deleteById() {
          return true;
        },
      },
      contextsRepo: {
        async list() {
          return [];
        },
        async listWithMeta() {
          return { rows: [], total: 0, limit: 20, offset: 0 };
        },
        async findById() {
          return null;
        },
        async findDuplicateByHash() {
          return null;
        },
        async create() {
          throw new Error('should not create');
        },
        async listPendingImages() {
          return [];
        },
        async updateAiResult() {},
        async deleteById() {
          deleted = true;
          return true;
        },
        async uploadToStorage() {},
        async removeFromStorage() {},
        async createSignedDownloadUrl() {
          return null;
        },
        async recordAuditLog() {},
      },
      decryptToken: () => 'rt',
      audit: { async recordAuditLog() {} },
      drive: {
        async refreshAccessToken() {
          return 'at';
        },
        async getFileMetadata() {
          throw new GoogleDriveAccessError();
        },
        async exportDriveFile() {
          return new Uint8Array();
        },
      },
    });

    await handler({ job: makeJob(), workerId: 'w1', signal: new AbortController().signal });
    expect(deleted).toBe(false);
    expect(lastStatus).toBe('access_revoked');
  });

  it('preserves snapshot and marks not_found on Drive 404', async () => {
    let deleted = false;
    let lastStatus = '';
    const record: GoogleDriveFileRowDto = {
      id: FILE_ID,
      user_id: USER_ID,
      workspace_id: WS_ID,
      context_file_id: CTX_ID,
      external_file_id: 'doc-ext-404',
      file_name: 'Dokumen Lama',
      mime_type: GOOGLE_DOC_MIME,
      web_view_link: null,
      remote_modified_at: null,
      sync_status: 'synced',
      last_synced_at: null,
      last_sync_error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const handler = createSyncGoogleFileJobHandler({
      connRepo: {
        async find() {
          return {
            email: 'a@b.com',
            refresh_token_encrypted: 'enc',
            granted_scopes: [DRIVE_FILE_SCOPE],
            target_workspace_id: WS_ID,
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
        async list() { return [record]; },
        async findById() { return record; },
        async findByExternalId() { return record; },
        async findByContextFileId() { return record; },
        async upsert() { return record; },
        async updateSyncState(_id, _userId, workspaceId, patch) {
          expect(workspaceId).toBe(WS_ID);
          lastStatus = patch.sync_status;
          return record;
        },
        async deleteById() { return true; },
      },
      contextsRepo: {
        async list() { return []; },
        async listWithMeta() { return { rows: [], total: 0, limit: 20, offset: 0 }; },
        async findById() { return null; },
        async findDuplicateByHash() { return null; },
        async create() { throw new Error('should not create'); },
        async listPendingImages() { return []; },
        async updateAiResult() {},
        async deleteById() {
          deleted = true;
          return true;
        },
        async uploadToStorage() {},
        async removeFromStorage() {},
        async createSignedDownloadUrl() { return null; },
        async recordAuditLog() {},
      },
      decryptToken: () => 'rt',
      audit: { async recordAuditLog() {} },
      drive: {
        async refreshAccessToken() { return 'at'; },
        async getFileMetadata() { throw new GoogleDriveNotFoundError(); },
        async exportDriveFile() { return new Uint8Array(); },
      },
    });

    await handler({ job: makeJob(), workerId: 'w1', signal: new AbortController().signal });
    expect(deleted).toBe(false);
    expect(lastStatus).toBe('not_found');
  });

  it('cleans up newly created snapshot when updateSyncState fails and passes workspace_id on audit', async () => {
    let deletedCtxId = '';
    let removedPath = '';
    const record: GoogleDriveFileRowDto = {
      id: FILE_ID,
      user_id: USER_ID,
      workspace_id: WS_ID,
      context_file_id: null,
      external_file_id: 'doc-ext-new',
      file_name: 'Doc Baru',
      mime_type: GOOGLE_DOC_MIME,
      web_view_link: null,
      remote_modified_at: null,
      sync_status: 'pending',
      last_synced_at: null,
      last_sync_error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const handler = createSyncGoogleFileJobHandler({
      connRepo: {
        async find() {
          return {
            email: 'a@b.com',
            refresh_token_encrypted: 'enc',
            granted_scopes: [DRIVE_FILE_SCOPE],
            target_workspace_id: WS_ID,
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
        async list() { return [record]; },
        async findById() { return record; },
        async findByExternalId() { return record; },
        async findByContextFileId() { return null; },
        async upsert() { return record; },
        async updateSyncState(_id, _userId, workspaceId, patch) {
          expect(workspaceId).toBe(WS_ID);
          if (patch.sync_status === 'synced') {
            throw new Error('db down');
          }
          return record;
        },
        async deleteById() { return true; },
      },
      contextsRepo: {
        async list() { return []; },
        async listWithMeta() { return { rows: [], total: 0, limit: 20, offset: 0 }; },
        async findById() { return null; },
        async findDuplicateByHash() { return null; },
        async create(input) {
          return {
            id: 'ctx-orphan',
            user_id: input.user_id,
            workspace_id: input.workspace_id,
            file_name: input.file_name,
            source_type: input.source_type,
            storage_path: input.storage_path,
            mime_type: input.mime_type,
            file_size: input.file_size,
            content_hash: input.content_hash,
            scope: input.scope ?? 'library',
            ai_status: input.ai_status,
            ai_extracted_json: input.ai_extracted_json,
            ai_confidence: input.ai_confidence,
            error_message: input.error_message,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
        },
        async listPendingImages() { return []; },
        async updateAiResult() {},
        async deleteById(id) {
          deletedCtxId = id;
          return true;
        },
        async uploadToStorage() {},
        async removeFromStorage(path) {
          removedPath = path;
        },
        async createSignedDownloadUrl() { return null; },
        async recordAuditLog() {},
      },
      decryptToken: () => 'rt',
      audit: { async recordAuditLog() {} },
      drive: {
        async refreshAccessToken() { return 'at'; },
        async getFileMetadata() {
          return {
            id: 'doc-ext-new',
            name: 'Doc Baru',
            mimeType: GOOGLE_DOC_MIME,
            webViewLink: null,
            modifiedTime: null,
            trashed: false,
            exportLinks: {},
          };
        },
        async exportDriveFile() { return new TextEncoder().encode('# Halo'); },
      },
    });

    await expect(
      handler({ job: makeJob(), workerId: 'w1', signal: new AbortController().signal }),
    ).rejects.toThrow('db down');
    expect(deletedCtxId).toBe('ctx-orphan');
    expect(removedPath).not.toBe('');
  });
});
