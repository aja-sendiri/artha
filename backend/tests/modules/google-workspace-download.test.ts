import { describe, expect, test } from 'bun:test';
import { AppException } from '../../src/exceptions/app-exception.js';
import {
  GOOGLE_DOC_MIME,
  GOOGLE_SHEET_MIME,
  GoogleDriveAccessError,
  XLSX_MIME,
} from '../../src/lib/google-drive-api.js';
import { DRIVE_FILE_SCOPE } from '../../src/lib/google-oauth.js';
import {
  DOCX_MIME,
  buildContentDispositionAttachment,
  downloadGoogleDriveFile,
  sanitizeDriveDownloadFileName,
} from '../../src/modules/google-workspace/google-workspace.download.js';
import type {
  GoogleDriveFileRowDto,
  GoogleDriveFilesRepository,
  GoogleWorkspaceConnectionDto,
  GoogleWorkspaceConnectionRepository,
} from '../../src/modules/google-workspace/google-workspace.dto.js';

const BASE_CONNECTION: GoogleWorkspaceConnectionDto = {
  email: 'demo@artha.test',
  refresh_token_encrypted: 'encrypted-token',
  granted_scopes: [DRIVE_FILE_SCOPE],
  target_workspace_id: 'ws-1',
  needs_reconnect: false,
  last_error: null,
};

const BASE_FILE: GoogleDriveFileRowDto = {
  id: 'file-1',
  user_id: 'user-1',
  workspace_id: 'ws-1',
  context_file_id: 'ctx-1',
  external_file_id: 'ext-doc-1',
  file_name: 'Panduan Arsitektur AI Router',
  mime_type: GOOGLE_DOC_MIME,
  web_view_link: 'https://docs.google.com/document/d/ext-doc-1',
  remote_modified_at: '2026-12-31T17:00:00.000Z',
  sync_status: 'synced',
  last_synced_at: '2026-12-31T17:18:00.000Z',
  last_sync_error: null,
  created_at: '2026-12-31T17:17:00.000Z',
  updated_at: '2026-12-31T17:18:00.000Z',
};

function makeConnRepo(
  connection: GoogleWorkspaceConnectionDto | null,
): GoogleWorkspaceConnectionRepository {
  return {
    async find() {
      return connection;
    },
    async save() {},
    async updateSettings() {
      return connection;
    },
    async markReconnectRequired() {},
    async remove() {},
  };
}

function makeFilesRepo(record: GoogleDriveFileRowDto | null): GoogleDriveFilesRepository {
  return {
    async list() {
      return record ? [record] : [];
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
    async upsert(input) {
      return {
        ...BASE_FILE,
        ...input,
      };
    },
    async updateSyncState() {
      return record;
    },
    async deleteById() {
      return record !== null;
    },
  };
}

describe('google workspace native download', () => {
  test('exports Google Docs as .docx and sanitizes header filenames', async () => {
    const exportedBytes = new Uint8Array([1, 2, 3, 4]);
    let capturedMime = '';

    const result = await downloadGoogleDriveFile('user-1', 'ws-1', 'file-1', {
      connRepo: makeConnRepo(BASE_CONNECTION),
      filesRepo: makeFilesRepo(BASE_FILE),
      decryptToken: () => 'refresh-token',
      drive: {
        async refreshAccessToken() {
          return 'access-token';
        },
        async getFileMetadata() {
          return {
            id: 'ext-doc-1',
            name: 'Panduan/Arsitektur\r\nAI Router',
            mimeType: GOOGLE_DOC_MIME,
            webViewLink: null,
            modifiedTime: null,
            trashed: false,
            exportLinks: {},
          };
        },
        async exportDriveFile(_token, _id, targetMime) {
          capturedMime = targetMime;
          return exportedBytes;
        },
      },
    });

    expect(capturedMime).toBe(DOCX_MIME);
    expect(result.mimeType).toBe(DOCX_MIME);
    expect(result.fileName).toBe('Panduan_ArsitekturAI Router.docx');
    expect(result.bytes).toEqual(exportedBytes);
    expect(buildContentDispositionAttachment('Laporan "Q4".docx')).toBe(
      `attachment; filename="Laporan _Q4_.docx"; filename*=UTF-8''Laporan%20%22Q4%22.docx`,
    );
    expect(sanitizeDriveDownloadFileName('   ', '.xlsx')).toBe('google-file.xlsx');
  });

  test('exports Google Sheets as .xlsx', async () => {
    const exportedBytes = new Uint8Array([9, 8, 7]);
    const result = await downloadGoogleDriveFile('user-1', 'ws-1', 'file-1', {
      connRepo: makeConnRepo(BASE_CONNECTION),
      filesRepo: makeFilesRepo({ ...BASE_FILE, mime_type: GOOGLE_SHEET_MIME }),
      decryptToken: () => 'refresh-token',
      drive: {
        async refreshAccessToken() {
          return 'access-token';
        },
        async getFileMetadata() {
          return {
            id: 'ext-sheet-1',
            name: 'Rekap Penjualan.xlsx',
            mimeType: GOOGLE_SHEET_MIME,
            webViewLink: null,
            modifiedTime: null,
            trashed: false,
            exportLinks: {},
          };
        },
        async exportDriveFile(_token, _id, targetMime) {
          expect(targetMime).toBe(XLSX_MIME);
          return exportedBytes;
        },
      },
    });

    expect(result.mimeType).toBe(XLSX_MIME);
    expect(result.fileName).toBe('Rekap Penjualan.xlsx');
    expect(result.bytes).toEqual(exportedBytes);
  });

  test('rejects unsupported mime types and revoked Drive access with clear status codes', async () => {
    await expect(
      downloadGoogleDriveFile('user-1', 'ws-1', 'file-1', {
        connRepo: makeConnRepo(BASE_CONNECTION),
        filesRepo: makeFilesRepo(BASE_FILE),
        decryptToken: () => 'refresh-token',
        drive: {
          async refreshAccessToken() {
            return 'access-token';
          },
          async getFileMetadata() {
            return {
              id: 'ext-slide-1',
              name: 'Pitch Deck',
              mimeType: 'application/vnd.google-apps.presentation',
              webViewLink: null,
              modifiedTime: null,
              trashed: false,
              exportLinks: {},
            };
          },
          async exportDriveFile() {
            return new Uint8Array();
          },
        },
      }),
    ).rejects.toMatchObject({ statusCode: 400 } satisfies Partial<AppException>);

    await expect(
      downloadGoogleDriveFile('user-1', 'ws-1', 'file-1', {
        connRepo: makeConnRepo(BASE_CONNECTION),
        filesRepo: makeFilesRepo(BASE_FILE),
        decryptToken: () => 'refresh-token',
        drive: {
          async refreshAccessToken() {
            return 'access-token';
          },
          async getFileMetadata() {
            throw new GoogleDriveAccessError();
          },
          async exportDriveFile() {
            return new Uint8Array();
          },
        },
      }),
    ).rejects.toMatchObject({ statusCode: 403 } satisfies Partial<AppException>);
  });
});
