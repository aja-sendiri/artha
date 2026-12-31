import type { Context } from 'hono';
import { successResponse } from '../../helpers/response.js';
import type { AuthVariables } from '../../middleware/auth.js';
import {
  buildContentDispositionAttachment,
  downloadGoogleDriveFile,
} from './google-workspace.download.js';
import {
  parseConnectBody,
  parseGoogleFileIdParam,
  parseLinkFilesBody,
  parseUpdateSettingsBody,
  parseWorkspaceIdQuery,
} from './google-workspace.request.js';
import {
  toGoogleDriveFileResource,
  toGoogleWorkspaceStatusResource,
} from './google-workspace.resource.js';
import {
  connectGoogleWorkspace,
  createGoogleWorkspaceAuthUrl,
  disconnectGoogleWorkspace,
  getGoogleWorkspaceConnection,
  issueGooglePickerToken,
  linkGoogleDriveFiles,
  listLinkedGoogleDriveFiles,
  triggerGoogleDriveFileSync,
  unlinkGoogleDriveFile,
  updateGoogleWorkspaceSettings,
} from './google-workspace.service.js';

type AppContext = Context<{ Variables: AuthVariables }>;

export async function handleGetGoogleWorkspaceStatus(c: AppContext) {
  const connection = await getGoogleWorkspaceConnection(c.get('user').id);
  return successResponse(
    c,
    toGoogleWorkspaceStatusResource(connection),
    'Status Google Workspace berhasil dimuat.',
  );
}

export async function handleCreateGoogleWorkspaceAuthUrl(c: AppContext) {
  const url = createGoogleWorkspaceAuthUrl(c.get('user').id);
  return successResponse(c, { url }, 'Tautan koneksi Google Workspace berhasil dibuat.');
}

export async function handleConnectGoogleWorkspace(c: AppContext) {
  const body = await parseConnectBody(c);
  const connection = await connectGoogleWorkspace(c.get('user').id, body);
  return successResponse(
    c,
    toGoogleWorkspaceStatusResource(connection),
    'Google Workspace berhasil dihubungkan.',
  );
}

export async function handleDisconnectGoogleWorkspace(c: AppContext) {
  await disconnectGoogleWorkspace(c.get('user').id);
  return successResponse(c, toGoogleWorkspaceStatusResource(null), 'Google Workspace diputuskan.');
}

export async function handleUpdateGoogleWorkspaceSettings(c: AppContext) {
  const body = await parseUpdateSettingsBody(c);
  const connection = await updateGoogleWorkspaceSettings(c.get('user').id, body);
  return successResponse(
    c,
    toGoogleWorkspaceStatusResource(connection),
    'Pengaturan Google Workspace berhasil diperbarui.',
  );
}

export async function handleIssueGooglePickerToken(c: AppContext) {
  const token = await issueGooglePickerToken(c.get('user').id);
  return successResponse(c, token, 'Token Google Picker berhasil dibuat.');
}

export async function handleListGoogleDriveFiles(c: AppContext) {
  const workspaceId = parseWorkspaceIdQuery(c);
  const rows = await listLinkedGoogleDriveFiles(c.get('user').id, workspaceId);
  return successResponse(
    c,
    rows.map(toGoogleDriveFileResource),
    'Daftar file Google Drive berhasil dimuat.',
  );
}

export async function handleLinkGoogleDriveFiles(c: AppContext) {
  const body = await parseLinkFilesBody(c);
  const rows = await linkGoogleDriveFiles(c.get('user').id, body);
  return successResponse(
    c,
    rows.map(toGoogleDriveFileResource),
    'File Google Drive berhasil ditautkan.',
    201,
  );
}

export async function handleTriggerGoogleDriveFileSync(c: AppContext) {
  const workspaceId = parseWorkspaceIdQuery(c);
  const fileId = parseGoogleFileIdParam(c);
  const result = await triggerGoogleDriveFileSync(c.get('user').id, workspaceId, fileId);
  return successResponse(c, result, 'Sinkronisasi file Google Drive dijadwalkan.');
}

export async function handleUnlinkGoogleDriveFile(c: AppContext) {
  const workspaceId = parseWorkspaceIdQuery(c);
  const fileId = parseGoogleFileIdParam(c);
  await unlinkGoogleDriveFile(c.get('user').id, workspaceId, fileId);
  return successResponse(c, null, 'Tautan file Google Drive dilepas.');
}

export async function handleDownloadGoogleDriveFile(c: AppContext) {
  const workspaceId = parseWorkspaceIdQuery(c);
  const fileId = parseGoogleFileIdParam(c);
  const result = await downloadGoogleDriveFile(c.get('user').id, workspaceId, fileId);
  return c.body(new Uint8Array(result.bytes), 200, {
    'Content-Type': result.mimeType,
    'Content-Disposition': buildContentDispositionAttachment(result.fileName),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
}
