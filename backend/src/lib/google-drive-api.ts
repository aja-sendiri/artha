import { z } from 'zod';
import { GoogleWorkspaceReconnectError } from './google-oauth.js';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3/files';
const TIMEOUT_MS = 30_000;

export const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
export const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';
export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const MARKDOWN_MIME = 'text/markdown';
export const MAX_EXPORT_BYTES = 15 * 1024 * 1024;

export class GoogleDriveAccessError extends Error {
  public constructor(message = 'Akses ke file Google Drive dicabut atau tidak diizinkan.') {
    super(message);
    this.name = 'GoogleDriveAccessError';
  }
}

export class GoogleDriveNotFoundError extends Error {
  public constructor(message = 'File tidak ditemukan di Google Drive.') {
    super(message);
    this.name = 'GoogleDriveNotFoundError';
  }
}

export class GoogleDriveApiError extends Error {
  public readonly status: number;

  public constructor(status: number, message: string) {
    super(message);
    this.name = 'GoogleDriveApiError';
    this.status = status;
  }
}

const driveFileMetaSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  mimeType: z.string().min(1),
  webViewLink: z.string().optional(),
  modifiedTime: z.string().optional(),
  trashed: z.boolean().optional(),
  exportLinks: z.record(z.string(), z.string()).optional(),
});

export interface DriveFileMetadata {
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
  readonly webViewLink: string | null;
  readonly modifiedTime: string | null;
  readonly trashed: boolean;
  readonly exportLinks: Readonly<Record<string, string>>;
}

function assertDriveResponseOk(response: Response, context: string): void {
  if (response.status === 401) {
    throw new GoogleWorkspaceReconnectError();
  }
  if (response.status === 403) {
    throw new GoogleDriveAccessError();
  }
  if (response.status === 404) {
    throw new GoogleDriveNotFoundError();
  }
  if (!response.ok) {
    throw new GoogleDriveApiError(
      response.status,
      `Google Drive ${context} failed with status ${response.status}.`,
    );
  }
}

function isAllowedGoogleExportUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'docs.google.com' ||
        parsed.hostname === 'www.googleapis.com' ||
        parsed.hostname.endsWith('.googleusercontent.com'))
    );
  } catch {
    return false;
  }
}

async function readBoundedBytes(response: Response, maxBytes: number): Promise<Uint8Array> {
  const lengthHeader = response.headers.get('content-length');
  if (lengthHeader !== null) {
    const declared = Number.parseInt(lengthHeader, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new GoogleDriveApiError(413, 'Ukuran file hasil ekspor melebihi batas 15 MB.');
    }
  }
  const reader = response.body?.getReader();
  if (reader === undefined) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > maxBytes) {
      throw new GoogleDriveApiError(413, 'Ukuran file hasil ekspor melebihi batas 15 MB.');
    }
    return buffer;
  }
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    if (value === undefined) {
      continue;
    }
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new GoogleDriveApiError(413, 'Ukuran file hasil ekspor melebihi batas 15 MB.');
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export async function getDriveFileMetadata(
  accessToken: string,
  fileId: string,
): Promise<DriveFileMetadata> {
  const url = new URL(`${DRIVE_API_BASE}/${encodeURIComponent(fileId)}`);
  url.searchParams.set(
    'fields',
    'id,name,mimeType,webViewLink,modifiedTime,trashed,exportLinks',
  );
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  assertDriveResponseOk(response, 'metadata');
  const parsed = driveFileMetaSchema.parse(await response.json());
  if (parsed.trashed === true) {
    throw new GoogleDriveNotFoundError('File telah dipindahkan ke sampah di Google Drive.');
  }
  return {
    id: parsed.id,
    name: parsed.name,
    mimeType: parsed.mimeType,
    webViewLink: parsed.webViewLink ?? null,
    modifiedTime: parsed.modifiedTime ?? null,
    trashed: parsed.trashed ?? false,
    exportLinks: parsed.exportLinks ?? {},
  };
}

export async function exportDriveFile(
  accessToken: string,
  fileId: string,
  targetMimeType: string,
  exportLinks?: Readonly<Record<string, string>>,
): Promise<Uint8Array> {
  const url = new URL(`${DRIVE_API_BASE}/${encodeURIComponent(fileId)}/export`);
  url.searchParams.set('mimeType', targetMimeType);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (response.status === 403 && exportLinks !== undefined) {
    const fallbackUrl = exportLinks[targetMimeType];
    if (fallbackUrl !== undefined && isAllowedGoogleExportUrl(fallbackUrl)) {
      const fallbackResponse = await fetch(fallbackUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      assertDriveResponseOk(fallbackResponse, 'export fallback');
      return readBoundedBytes(fallbackResponse, MAX_EXPORT_BYTES);
    }
  }

  assertDriveResponseOk(response, 'export');
  return readBoundedBytes(response, MAX_EXPORT_BYTES);
}

export async function downloadDriveFile(
  accessToken: string,
  fileId: string,
): Promise<Uint8Array> {
  const url = new URL(`${DRIVE_API_BASE}/${encodeURIComponent(fileId)}`);
  url.searchParams.set('alt', 'media');
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  assertDriveResponseOk(response, 'download');
  return readBoundedBytes(response, MAX_EXPORT_BYTES);
}

const driveFileListSchema = z.object({
  files: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        mimeType: z.string().min(1),
        webViewLink: z.string().optional(),
      }),
    )
    .default([]),
});

export async function findDriveFileByDraftId(
  accessToken: string,
  draftId: string,
  mimeType: string,
): Promise<{
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
  readonly webViewLink: string | null;
} | null> {
  const safeDraftId = draftId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (safeDraftId === '') {
    return null;
  }
  const url = new URL(DRIVE_API_BASE);
  url.searchParams.set(
    'q',
    `appProperties has { key='artha_draft_id' and value='${safeDraftId}' } and mimeType='${mimeType}' and trashed=false`,
  );
  url.searchParams.set('fields', 'files(id,name,mimeType,webViewLink)');
  url.searchParams.set('pageSize', '1');
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  assertDriveResponseOk(response, 'list by draft id');
  const parsed = driveFileListSchema.safeParse(await response.json());
  if (!parsed.success || parsed.data.files[0] === undefined) {
    return null;
  }
  const file = parsed.data.files[0];
  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    webViewLink: file.webViewLink ?? null,
  };
}

export async function tagDriveFileDraftId(
  accessToken: string,
  fileId: string,
  draftId: string,
): Promise<void> {
  const safeDraftId = draftId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (safeDraftId === '') {
    return;
  }
  const url = new URL(`${DRIVE_API_BASE}/${encodeURIComponent(fileId)}`);
  const response = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ appProperties: { artha_draft_id: safeDraftId } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  assertDriveResponseOk(response, 'tag draft id');
}
