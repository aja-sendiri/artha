import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { env } from '../../src/config/env.js';
import { encryptSecret } from '../../src/lib/crypto.js';
import { consumeOAuthStateNonce } from '../../src/lib/oauth-state-nonce.js';
import { DRIVE_FILE_SCOPE, GMAIL_READONLY_SCOPE } from '../../src/lib/google-oauth.js';

const originalEnv = {
  googleClientId: env.googleClientId,
  googleClientSecret: env.googleClientSecret,
  appEncryptionKey: env.appEncryptionKey,
};

beforeEach(() => {
  Object.assign(env, {
    googleClientId: 'client-id',
    googleClientSecret: 'client-secret',
    appEncryptionKey: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  });
});

afterEach(() => {
  Object.assign(env, originalEnv);
});
import type { AuditLogInputDto } from '../../src/modules/approvals/approvals.dto.js';
import type {
  GoogleDriveFileRowDto,
  GoogleDriveFilesRepository,
  GoogleWorkspaceConnectionDto,
  GoogleWorkspaceConnectionRepository,
  GoogleWorkspaceOAuthClient,
} from '../../src/modules/google-workspace/google-workspace.dto.js';
import {
  connectGoogleWorkspace,
  createGoogleWorkspaceState,
  disconnectGoogleWorkspace,
  issueGooglePickerToken,
  linkGoogleDriveFiles,
  unlinkGoogleDriveFile,
} from '../../src/modules/google-workspace/google-workspace.service.js';

function createConnRepo(initial: GoogleWorkspaceConnectionDto | null = null) {
  let current = initial;
  const repo: GoogleWorkspaceConnectionRepository = {
    async find() {
      return current;
    },
    async save(_userId, conn) {
      current = conn;
    },
    async updateSettings(_userId, settings) {
      if (current === null) return null;
      current = { ...current, ...settings };
      return current;
    },
    async markReconnectRequired(_userId, errorMessage) {
      if (current !== null) {
        current = { ...current, needs_reconnect: true, last_error: errorMessage };
      }
    },
    async remove() {
      current = null;
    },
  };
  return { repo, get: () => current };
}

function createOAuth(scopes: readonly string[]): GoogleWorkspaceOAuthClient {
  return {
    async exchangeCode() {
      return { email: 'owner@example.com', refreshToken: 'rt-ws', grantedScopes: scopes };
    },
    async refreshAccessToken() {
      return 'at-drive-file-only';
    },
    async revokeToken() {},
    async getFileMetadata(_token, fileId) {
      return {
        id: fileId,
        name: 'Stok',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        webViewLink: 'https://docs.google.com/spreadsheets/d/1',
        modifiedTime: null,
        trashed: false,
        exportLinks: {},
      };
    },
  };
}

describe('google-workspace service', () => {
  it('rejects connection grants that include Gmail scopes', async () => {
    const store = createConnRepo();
    const state = createGoogleWorkspaceState('user-1');
    await expect(
      connectGoogleWorkspace(
        'user-1',
        { code: 'c1', state },
        store.repo,
        createOAuth(['openid', 'email', DRIVE_FILE_SCOPE, GMAIL_READONLY_SCOPE]),
        { async recordAuditLog() {} },
        async () => 'ws-default',
        async (nonce, expiresAt) => consumeOAuthStateNonce(nonce, expiresAt),
      ),
    ).rejects.toThrow();
    expect(store.get()).toBeNull();
  });

  it('connects cleanly with drive.file-only grant and issues ephemeral picker token', async () => {
    const store = createConnRepo();
    const state = createGoogleWorkspaceState('user-1');
    const audits: AuditLogInputDto[] = [];
    await connectGoogleWorkspace(
      'user-1',
      { code: 'c1', state },
      store.repo,
      createOAuth(['openid', 'email', DRIVE_FILE_SCOPE]),
      {
        async recordAuditLog(entry) {
          audits.push(entry);
        },
      },
      async () => 'ws-default',
      async (nonce, expiresAt) => consumeOAuthStateNonce(nonce, expiresAt),
    );

    expect(audits).toHaveLength(1);
    expect(audits[0]?.event).toBe('google_workspace_connected');
    expect(audits[0]?.workspace_id).toBe('ws-default');

    const token = await issueGooglePickerToken(
      'user-1',
      store.repo,
      createOAuth(['openid', 'email', DRIVE_FILE_SCOPE]),
    );
    expect(token.access_token).toBe('at-drive-file-only');
    expect('refresh_token' in token).toBe(false);
  });

  it('records disconnect audit log in the resolved default workspace', async () => {
    const store = createConnRepo({
      email: 'owner@example.com',
      refresh_token_encrypted: encryptSecret('rt'),
      granted_scopes: ['openid', 'email', DRIVE_FILE_SCOPE],
      target_workspace_id: 'ws-active',
      needs_reconnect: false,
      last_error: null,
    });
    const audits: AuditLogInputDto[] = [];
    await disconnectGoogleWorkspace(
      'user-1',
      store.repo,
      createOAuth([DRIVE_FILE_SCOPE]),
      {
        async recordAuditLog(entry) {
          audits.push(entry);
        },
      },
      async () => 'ws-default',
      async () => true,
    );

    expect(store.get()).toBeNull();
    expect(audits).toHaveLength(1);
    expect(audits[0]?.event).toBe('google_workspace_disconnected');
    expect(audits[0]?.workspace_id).toBe('ws-default');
  });

  it('refuses picker token if stored scopes ever contain Gmail scopes', async () => {
    const store = createConnRepo({
      email: 'owner@example.com',
      refresh_token_encrypted: encryptSecret('rt'),
      granted_scopes: ['openid', 'email', DRIVE_FILE_SCOPE, GMAIL_READONLY_SCOPE],
      target_workspace_id: null,
      needs_reconnect: false,
      last_error: null,
    });
    await expect(
      issueGooglePickerToken('user-1', store.repo, createOAuth([DRIVE_FILE_SCOPE])),
    ).rejects.toThrow();
  });

  it('records link audit log with the active workspace_id', async () => {
    const store = createConnRepo({
      email: 'owner@example.com',
      refresh_token_encrypted: encryptSecret('rt'),
      granted_scopes: ['openid', 'email', DRIVE_FILE_SCOPE],
      target_workspace_id: 'ws-default',
      needs_reconnect: false,
      last_error: null,
    });
    const row: GoogleDriveFileRowDto = {
      id: '22222222-2222-4222-8222-222222222222',
      user_id: 'user-1',
      workspace_id: 'ws-active',
      context_file_id: null,
      external_file_id: 'ext-2',
      file_name: 'Stok',
      mime_type: 'application/vnd.google-apps.spreadsheet',
      web_view_link: 'https://docs.google.com/spreadsheets/d/1',
      remote_modified_at: null,
      sync_status: 'pending',
      last_synced_at: null,
      last_sync_error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const filesRepo: GoogleDriveFilesRepository = {
      async list() {
        return [row];
      },
      async findById() {
        return row;
      },
      async findByExternalId() {
        return null;
      },
      async findByContextFileId() {
        return null;
      },
      async upsert() {
        return row;
      },
      async updateSyncState() {
        return row;
      },
      async deleteById() {
        return true;
      },
    };
    const audits: AuditLogInputDto[] = [];
    await linkGoogleDriveFiles(
      'user-1',
      { workspace_id: 'ws-active', files: [{ external_file_id: 'ext-2' }] },
      {
        connRepo: store.repo,
        filesRepo,
        oauth: createOAuth(['openid', 'email', DRIVE_FILE_SCOPE]),
        syncQueue: {
          async enqueueSyncGoogleFile() {
            return {
              job: {
                id: 'job-1',
                user_id: 'user-1',
                workspace_id: 'ws-active',
                job_type: 'sync_google_file',
                idempotency_key: 'idem-1',
                payload: {},
                status: 'queued',
                attempts: 0,
                max_attempts: 3,
                last_error: null,
                run_at: new Date().toISOString(),
                started_at: null,
                finished_at: null,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              },
              alreadyQueued: false,
            };
          },
        },
        workspaceChecker: {
          async existsForOwner() {
            return true;
          },
        },
        audit: {
          async recordAuditLog(entry) {
            audits.push(entry);
          },
        },
      },
    );

    expect(audits).toHaveLength(1);
    expect(audits[0]?.event).toBe('google_file_linked');
    expect(audits[0]?.workspace_id).toBe('ws-active');
    expect(audits[0]?.entity_id).toBe(row.id);
  });

  it('unlinks file without deleting Drive content', async () => {
    let deleted = false;
    const audits: AuditLogInputDto[] = [];
    const row: GoogleDriveFileRowDto = {
      id: '11111111-1111-4111-8111-111111111111',
      user_id: 'user-1',
      workspace_id: 'ws-active',
      context_file_id: null,
      external_file_id: 'ext-1',
      file_name: 'Stok',
      mime_type: 'application/vnd.google-apps.spreadsheet',
      web_view_link: null,
      remote_modified_at: null,
      sync_status: 'synced',
      last_synced_at: null,
      last_sync_error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const filesRepo: GoogleDriveFilesRepository = {
      async list() {
        return [row];
      },
      async findById() {
        return row;
      },
      async findByExternalId() {
        return row;
      },
      async findByContextFileId() {
        return null;
      },
      async upsert() {
        return row;
      },
      async updateSyncState() {
        return row;
      },
      async deleteById() {
        deleted = true;
        return true;
      },
    };
    await unlinkGoogleDriveFile('user-1', 'ws-active', row.id, filesRepo, {
      async recordAuditLog(entry) {
        audits.push(entry);
      },
    });
    expect(deleted).toBe(true);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.event).toBe('google_file_unlinked');
    expect(audits[0]?.workspace_id).toBe('ws-active');
    expect(audits[0]?.entity_id).toBe(row.id);
  });

  it('validates all candidates before upserting any file on linkGoogleDriveFiles', async () => {
    const store = createConnRepo({
      email: 'a@b.com',
      refresh_token_encrypted: encryptSecret('rt'),
      granted_scopes: ['openid', 'email', DRIVE_FILE_SCOPE],
      target_workspace_id: 'ws-default',
      needs_reconnect: false,
      last_error: null,
    });
    let upsertCount = 0;
    let queueCount = 0;
    const oauth = createOAuth(['openid', 'email', DRIVE_FILE_SCOPE]);
    await expect(
      linkGoogleDriveFiles(
        'user-1',
        {
          workspace_id: 'ws-active',
          files: [{ external_file_id: 'valid-sheet' }, { external_file_id: 'bad-pdf' }],
        },
        {
          connRepo: store.repo,
          filesRepo: {
            async list() { return []; },
            async findById() { return null; },
            async findByExternalId() { return null; },
            async findByContextFileId() { return null; },
            async upsert() {
              upsertCount += 1;
              throw new Error('should not upsert');
            },
            async updateSyncState() { return null; },
            async deleteById() { return true; },
          },
          oauth: {
            ...oauth,
            async getFileMetadata(_token, id) {
              return {
                id,
                name: id,
                mimeType: id === 'valid-sheet' ? 'application/vnd.google-apps.spreadsheet' : 'application/pdf',
                webViewLink: null,
                modifiedTime: null,
                trashed: false,
                exportLinks: {},
              };
            },
          },
          syncQueue: {
            async enqueueSyncGoogleFile() {
              queueCount += 1;
              return { job: {} as never, alreadyQueued: false };
            },
          },
          workspaceChecker: { async existsForOwner() { return true; } },
          audit: { async recordAuditLog() {} },
        },
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(upsertCount).toBe(0);
    expect(queueCount).toBe(0);
  });

  it('skips duplicate audit log when concurrent delete already removed file', async () => {
    const audits: AuditLogInputDto[] = [];
    const row: GoogleDriveFileRowDto = {
      id: '11111111-1111-4111-8111-111111111111',
      user_id: 'user-1',
      workspace_id: 'ws-active',
      context_file_id: null,
      external_file_id: 'ext-1',
      file_name: 'Stok',
      mime_type: 'application/vnd.google-apps.spreadsheet',
      web_view_link: null,
      remote_modified_at: null,
      sync_status: 'synced',
      last_synced_at: null,
      last_sync_error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    await unlinkGoogleDriveFile(
      'user-1',
      'ws-active',
      row.id,
      {
        async list() { return [row]; },
        async findById() { return row; },
        async findByExternalId() { return row; },
        async findByContextFileId() { return null; },
        async upsert() { return row; },
        async updateSyncState() { return row; },
        async deleteById() { return false; },
      },
      {
        async recordAuditLog(entry) { audits.push(entry); },
      },
    );
    expect(audits).toHaveLength(0);
  });
});
