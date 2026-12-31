import { AppException } from '../../exceptions/app-exception.js';
import { decryptSecret } from '../../lib/crypto.js';
import {
  GOOGLE_DOC_MIME,
  GOOGLE_SHEET_MIME,
  GoogleDriveAccessError,
  GoogleDriveApiError,
  GoogleDriveNotFoundError,
  XLSX_MIME,
  exportDriveFile,
  getDriveFileMetadata,
} from '../../lib/google-drive-api.js';
import {
  GoogleWorkspaceReconnectError,
  hasOnlyDriveFileWorkspaceScope,
  refreshWorkspaceAccessToken,
} from '../../lib/google-oauth.js';
import type {
  GoogleDriveFilesRepository,
  GoogleWorkspaceConnectionRepository,
} from './google-workspace.dto.js';
import {
  supabaseGoogleDriveFilesRepository,
  supabaseGoogleWorkspaceConnectionRepository,
} from './google-workspace.repository.js';

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface NativeDriveExportSpec {
  readonly targetMimeType: string;
  readonly extension: '.docx' | '.xlsx';
  readonly fileName: string;
}

export interface DownloadedGoogleDriveFile {
  readonly bytes: Uint8Array;
  readonly mimeType: string;
  readonly fileName: string;
}

export interface DownloadGoogleDriveFileClient {
  refreshAccessToken(refreshToken: string): Promise<string>;
  getFileMetadata: typeof getDriveFileMetadata;
  exportDriveFile: typeof exportDriveFile;
}

export interface DownloadGoogleDriveFileDependencies {
  readonly filesRepo?: GoogleDriveFilesRepository | undefined;
  readonly connRepo?: GoogleWorkspaceConnectionRepository | undefined;
  readonly drive?: DownloadGoogleDriveFileClient | undefined;
  readonly decryptToken?: ((encrypted: string) => string) | undefined;
}

const defaultDriveClient: DownloadGoogleDriveFileClient = {
  refreshAccessToken: refreshWorkspaceAccessToken,
  getFileMetadata: getDriveFileMetadata,
  exportDriveFile,
};

function stripControlCharacters(value: string): string {
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0x20 && code !== 0x7f) {
      result += value[index];
    }
  }
  return result;
}

export function sanitizeDriveDownloadFileName(
  rawName: string,
  extension: '.docx' | '.xlsx',
): string {
  const cleaned = stripControlCharacters(rawName)
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim()
    .slice(0, 180);
  const base = cleaned === '' ? 'google-file' : cleaned;
  return base.toLowerCase().endsWith(extension) ? base : `${base}${extension}`;
}

export function resolveNativeDriveExportSpec(
  mimeType: string,
  fileName: string,
): NativeDriveExportSpec | null {
  if (mimeType === GOOGLE_DOC_MIME) {
    return {
      targetMimeType: DOCX_MIME,
      extension: '.docx',
      fileName: sanitizeDriveDownloadFileName(fileName, '.docx'),
    };
  }
  if (mimeType === GOOGLE_SHEET_MIME) {
    return {
      targetMimeType: XLSX_MIME,
      extension: '.xlsx',
      fileName: sanitizeDriveDownloadFileName(fileName, '.xlsx'),
    };
  }
  return null;
}

function toAsciiFallbackFileName(fileName: string): string {
  let result = '';
  for (let index = 0; index < fileName.length; index += 1) {
    const code = fileName.charCodeAt(index);
    if (code >= 0x20 && code <= 0x7e && fileName[index] !== '"' && fileName[index] !== '\\') {
      result += fileName[index];
    } else {
      result += '_';
    }
  }
  return result === '' ? 'google-file' : result;
}

export function buildContentDispositionAttachment(fileName: string): string {
  const asciiFallback = toAsciiFallbackFileName(fileName);
  const encoded = encodeURIComponent(fileName);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export async function downloadGoogleDriveFile(
  userId: string,
  workspaceId: string,
  fileId: string,
  deps: DownloadGoogleDriveFileDependencies = {},
): Promise<DownloadedGoogleDriveFile> {
  const filesRepo = deps.filesRepo ?? supabaseGoogleDriveFilesRepository;
  const connRepo = deps.connRepo ?? supabaseGoogleWorkspaceConnectionRepository;
  const drive = deps.drive ?? defaultDriveClient;
  const decryptToken = deps.decryptToken ?? decryptSecret;

  const connection = await connRepo.find(userId);
  if (
    connection === null ||
    connection.needs_reconnect ||
    !hasOnlyDriveFileWorkspaceScope(connection.granted_scopes)
  ) {
    throw new AppException(400, 'Koneksi Google Workspace perlu dihubungkan ulang.');
  }

  const record = await filesRepo.findById(fileId, userId, workspaceId);
  if (record === null) {
    throw new AppException(404, 'File Google Drive tertaut tidak ditemukan.');
  }

  let accessToken: string;
  try {
    accessToken = await drive.refreshAccessToken(
      decryptToken(connection.refresh_token_encrypted),
    );
  } catch (error: unknown) {
    if (error instanceof GoogleWorkspaceReconnectError) {
      await connRepo.markReconnectRequired(userId, error.message);
      throw new AppException(401, error.message);
    }
    throw error;
  }

  let meta;
  try {
    meta = await drive.getFileMetadata(accessToken, record.external_file_id);
  } catch (error: unknown) {
    if (error instanceof GoogleDriveAccessError) {
      throw new AppException(403, error.message);
    }
    if (error instanceof GoogleDriveNotFoundError) {
      throw new AppException(404, error.message);
    }
    throw error;
  }

  const spec = resolveNativeDriveExportSpec(meta.mimeType, meta.name);
  if (spec === null) {
    throw new AppException(
      400,
      'Format unduhan langsung saat ini hanya mendukung Google Docs (.docx) dan Google Sheets (.xlsx).',
    );
  }

  let bytes: Uint8Array;
  try {
    bytes = await drive.exportDriveFile(
      accessToken,
      meta.id,
      spec.targetMimeType,
      meta.exportLinks,
    );
  } catch (error: unknown) {
    if (error instanceof GoogleWorkspaceReconnectError) {
      await connRepo.markReconnectRequired(userId, error.message);
      throw new AppException(401, error.message);
    }
    if (error instanceof GoogleDriveAccessError) {
      throw new AppException(403, error.message);
    }
    if (error instanceof GoogleDriveNotFoundError) {
      throw new AppException(404, error.message);
    }
    if (error instanceof GoogleDriveApiError && error.status === 413) {
      throw new AppException(413, error.message);
    }
    throw error;
  }

  return {
    bytes,
    mimeType: spec.targetMimeType,
    fileName: spec.fileName,
  };
}
