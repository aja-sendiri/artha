import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { getJobQueue } from '../../jobs/job-queue.js';
import { decryptSecret, encryptSecret } from '../../lib/crypto.js';
import {
  consumeOAuthStateNonceDurable,
  generateOAuthStateNonce,
  type OAuthStateNonceConsumer,
} from '../../lib/oauth-state-nonce.js';
import {
  GOOGLE_DOC_MIME,
  GOOGLE_SHEET_MIME,
  GoogleDriveAccessError,
  GoogleDriveNotFoundError,
  getDriveFileMetadata,
} from '../../lib/google-drive-api.js';
import {
  GoogleWorkspaceReconnectError,
  buildGoogleWorkspaceAuthUrl,
  exchangeGoogleWorkspaceCode,
  hasOnlyDriveFileWorkspaceScope,
  isGoogleConfigured,
  refreshWorkspaceAccessToken,
  revokeGoogleToken,
} from '../../lib/google-oauth.js';
import {
  shouldRevokeGoogleProjectGrant,
  type GoogleRevokeGuard,
} from '../../lib/google-revoke-guard.js';
import type { ApprovalsRepository, AuditLogInputDto } from '../approvals/approvals.dto.js';
import { supabaseApprovalsRepository } from '../approvals/approvals.repository.js';
import { ensureDefaultWorkspace } from '../workspaces/workspaces.service.js';
import type { WorkspaceOwnershipChecker } from '../gmail/gmail.dto.js';
import { supabaseWorkspaceOwnershipChecker } from '../gmail/gmail.repository.js';
import type {
  ConnectGoogleWorkspaceDto,
  GoogleDriveFileRowDto,
  GoogleDriveFilesRepository,
  GoogleFileSyncQueue,
  GoogleWorkspaceConnectionDto,
  GoogleWorkspaceConnectionRepository,
  GoogleWorkspaceOAuthClient,
  LinkGoogleDriveFilesDto,
  UpdateGoogleWorkspaceSettingsDto,
} from './google-workspace.dto.js';
import {
  supabaseGoogleDriveFilesRepository,
  supabaseGoogleWorkspaceConnectionRepository,
} from './google-workspace.repository.js';

export {
  supabaseGoogleDriveFilesRepository,
  supabaseGoogleWorkspaceConnectionRepository,
};

type AuditRecorder = Pick<ApprovalsRepository, 'recordAuditLog'>;
type DefaultWorkspaceResolver = (userId: string) => Promise<string>;

const defaultWorkspaceResolver: DefaultWorkspaceResolver = async (userId) =>
  (await ensureDefaultWorkspace(userId)).id;

async function recordAccountAuditLog(
  audit: AuditRecorder,
  resolveDefaultWorkspaceId: DefaultWorkspaceResolver,
  entry: Omit<AuditLogInputDto, 'workspace_id'>,
): Promise<void> {
  try {
    const workspaceId = await resolveDefaultWorkspaceId(entry.user_id);
    await audit.recordAuditLog({
      ...entry,
      workspace_id: workspaceId,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('Failed to write audit log:', message);
  }
}

const STATE_TTL_MS = 10 * 60 * 1000;
const SUPPORTED_DRIVE_MIMES = new Set<string>([GOOGLE_SHEET_MIME, GOOGLE_DOC_MIME]);
const stateSchema = z.object({
  user_id: z.string(),
  purpose: z.literal('google_workspace'),
  expires_at: z.number(),
  nonce: z.string().min(1),
});

const defaultOAuthClient: GoogleWorkspaceOAuthClient = {
  exchangeCode: exchangeGoogleWorkspaceCode,
  refreshAccessToken: refreshWorkspaceAccessToken,
  revokeToken: revokeGoogleToken,
  getFileMetadata: getDriveFileMetadata,
};

const defaultSyncQueue: GoogleFileSyncQueue = {
  async enqueueSyncGoogleFile(payload) {
    const queue = getJobQueue();
    if (queue.enqueueSyncGoogleFile === undefined) {
      throw new AppException(503, 'Antrean sinkronisasi Google Drive belum tersedia.');
    }
    return queue.enqueueSyncGoogleFile(payload);
  },
};

function assertConfigured(): void {
  if (!isGoogleConfigured()) {
    throw new AppException(503, 'Integrasi Google Workspace belum tersedia di server ini.');
  }
}

async function isValidState(
  state: string,
  userId: string,
  consumeNonce: OAuthStateNonceConsumer,
): Promise<boolean> {
  try {
    const parsed = stateSchema.parse(JSON.parse(decryptSecret(state)));
    if (
      parsed.user_id !== userId ||
      parsed.purpose !== 'google_workspace' ||
      parsed.expires_at <= Date.now()
    ) {
      return false;
    }
    return await consumeNonce(parsed.nonce, parsed.expires_at, 'google_workspace', userId);
  } catch {
    return false;
  }
}

export function createGoogleWorkspaceState(
  userId: string,
  expiresAt = Date.now() + STATE_TTL_MS,
): string {
  return encryptSecret(
    JSON.stringify({
      user_id: userId,
      purpose: 'google_workspace',
      expires_at: expiresAt,
      nonce: generateOAuthStateNonce(),
    }),
  );
}

export function createGoogleWorkspaceAuthUrl(userId: string): string {
  assertConfigured();
  return buildGoogleWorkspaceAuthUrl(createGoogleWorkspaceState(userId));
}

export async function getGoogleWorkspaceConnection(
  userId: string,
  repo: GoogleWorkspaceConnectionRepository = supabaseGoogleWorkspaceConnectionRepository,
): Promise<GoogleWorkspaceConnectionDto | null> {
  return repo.find(userId);
}

export async function connectGoogleWorkspace(
  userId: string,
  input: ConnectGoogleWorkspaceDto,
  repo: GoogleWorkspaceConnectionRepository = supabaseGoogleWorkspaceConnectionRepository,
  oauth: GoogleWorkspaceOAuthClient = defaultOAuthClient,
  audit: AuditRecorder = supabaseApprovalsRepository,
  resolveDefaultWorkspaceId: DefaultWorkspaceResolver = defaultWorkspaceResolver,
  consumeNonce: OAuthStateNonceConsumer = consumeOAuthStateNonceDurable,
): Promise<GoogleWorkspaceConnectionDto> {
  assertConfigured();
  if (!(await isValidState(input.state, userId, consumeNonce))) {
    throw new AppException(
      400,
      'Sesi koneksi Google Workspace tidak valid atau kedaluwarsa. Silakan ulangi.',
    );
  }

  const grant = await oauth.exchangeCode(input.code);
  if (grant === null || !hasOnlyDriveFileWorkspaceScope(grant.grantedScopes)) {
    throw new AppException(
      400,
      'Google Workspace belum terhubung. Pastikan hanya izin Google Drive file yang diberikan.',
    );
  }

  const existing = await repo.find(userId);
  const connection: GoogleWorkspaceConnectionDto = {
    email: grant.email,
    refresh_token_encrypted: encryptSecret(grant.refreshToken),
    granted_scopes: grant.grantedScopes,
    target_workspace_id: existing?.target_workspace_id ?? null,
    needs_reconnect: false,
    last_error: null,
  };
  await repo.save(userId, connection);
  await recordAccountAuditLog(audit, resolveDefaultWorkspaceId, {
    user_id: userId,
    entity_type: 'google_workspace',
    entity_id: userId,
    event: 'google_workspace_connected',
    metadata: { email: connection.email },
  });
  return connection;
}

export async function disconnectGoogleWorkspace(
  userId: string,
  repo: GoogleWorkspaceConnectionRepository = supabaseGoogleWorkspaceConnectionRepository,
  oauth: GoogleWorkspaceOAuthClient = defaultOAuthClient,
  audit: AuditRecorder = supabaseApprovalsRepository,
  resolveDefaultWorkspaceId: DefaultWorkspaceResolver = defaultWorkspaceResolver,
  shouldRevoke: GoogleRevokeGuard = shouldRevokeGoogleProjectGrant,
): Promise<void> {
  const connection = await repo.find(userId);
  if (connection === null) return;

  await repo.remove(userId);
  await recordAccountAuditLog(audit, resolveDefaultWorkspaceId, {
    user_id: userId,
    entity_type: 'google_workspace',
    entity_id: userId,
    event: 'google_workspace_disconnected',
    metadata: { email: connection.email },
  });
  const canRevoke = await shouldRevoke(userId, 'google_workspace');
  if (!canRevoke) {
    return;
  }
  try {
    await oauth.revokeToken(decryptSecret(connection.refresh_token_encrypted));
  } catch (error: unknown) {
    console.error(
      'Failed to revoke Google Workspace token:',
      error instanceof Error ? error.message : error,
    );
  }
}

export async function updateGoogleWorkspaceSettings(
  userId: string,
  input: UpdateGoogleWorkspaceSettingsDto,
  repo: GoogleWorkspaceConnectionRepository = supabaseGoogleWorkspaceConnectionRepository,
  workspaceChecker: WorkspaceOwnershipChecker = supabaseWorkspaceOwnershipChecker,
): Promise<GoogleWorkspaceConnectionDto> {
  const existing = await repo.find(userId);
  if (existing === null) {
    throw new AppException(404, 'Google Workspace belum terhubung.');
  }
  if (input.target_workspace_id !== undefined && input.target_workspace_id !== null) {
    const owned = await workspaceChecker.existsForOwner(input.target_workspace_id, userId);
    if (!owned) {
      throw new AppException(404, 'Workspace tidak ditemukan.');
    }
  }
  const updated = await repo.updateSettings(userId, input);
  if (updated === null) {
    throw new AppException(404, 'Google Workspace belum terhubung.');
  }
  return updated;
}

export async function issueGooglePickerToken(
  userId: string,
  repo: GoogleWorkspaceConnectionRepository = supabaseGoogleWorkspaceConnectionRepository,
  oauth: GoogleWorkspaceOAuthClient = defaultOAuthClient,
): Promise<{ readonly access_token: string; readonly expires_in: number }> {
  assertConfigured();
  const connection = await repo.find(userId);
  if (connection === null) {
    throw new AppException(404, 'Hubungkan Google Workspace terlebih dahulu di Pengaturan > Integrasi.');
  }
  if (connection.needs_reconnect || !hasOnlyDriveFileWorkspaceScope(connection.granted_scopes)) {
    throw new AppException(
      400,
      'Izin Google Workspace terisolasi belum aktif. Hubungkan ulang di Pengaturan > Integrasi.',
    );
  }

  try {
    const accessToken = await oauth.refreshAccessToken(
      decryptSecret(connection.refresh_token_encrypted),
    );
    return { access_token: accessToken, expires_in: 3000 };
  } catch (error: unknown) {
    if (error instanceof GoogleWorkspaceReconnectError) {
      await repo.markReconnectRequired(userId, error.message);
      throw new AppException(401, error.message);
    }
    throw error;
  }
}

export async function listLinkedGoogleDriveFiles(
  userId: string,
  workspaceId: string,
  filesRepo: GoogleDriveFilesRepository = supabaseGoogleDriveFilesRepository,
  workspaceChecker: WorkspaceOwnershipChecker = supabaseWorkspaceOwnershipChecker,
): Promise<GoogleDriveFileRowDto[]> {
  const owned = await workspaceChecker.existsForOwner(workspaceId, userId);
  if (!owned) {
    throw new AppException(404, 'Workspace tidak ditemukan.');
  }
  return filesRepo.list(userId, workspaceId);
}

export async function linkGoogleDriveFiles(
  userId: string,
  input: LinkGoogleDriveFilesDto,
  deps: {
    readonly connRepo?: GoogleWorkspaceConnectionRepository;
    readonly filesRepo?: GoogleDriveFilesRepository;
    readonly oauth?: GoogleWorkspaceOAuthClient;
    readonly syncQueue?: GoogleFileSyncQueue;
    readonly workspaceChecker?: WorkspaceOwnershipChecker;
    readonly audit?: AuditRecorder;
  } = {},
): Promise<GoogleDriveFileRowDto[]> {
  const connRepo = deps.connRepo ?? supabaseGoogleWorkspaceConnectionRepository;
  const filesRepo = deps.filesRepo ?? supabaseGoogleDriveFilesRepository;
  const oauth = deps.oauth ?? defaultOAuthClient;
  const syncQueue = deps.syncQueue ?? defaultSyncQueue;
  const workspaceChecker = deps.workspaceChecker ?? supabaseWorkspaceOwnershipChecker;
  const audit = deps.audit ?? supabaseApprovalsRepository;

  const owned = await workspaceChecker.existsForOwner(input.workspace_id, userId);
  if (!owned) {
    throw new AppException(404, 'Workspace tidak ditemukan.');
  }

  const connection = await connRepo.find(userId);
  if (connection === null) {
    throw new AppException(404, 'Hubungkan Google Workspace terlebih dahulu di Pengaturan > Integrasi.');
  }
  if (connection.needs_reconnect || !hasOnlyDriveFileWorkspaceScope(connection.granted_scopes)) {
    throw new AppException(400, 'Koneksi Google Workspace perlu dihubungkan ulang.');
  }

  let accessToken: string;
  try {
    accessToken = await oauth.refreshAccessToken(
      decryptSecret(connection.refresh_token_encrypted),
    );
  } catch (error: unknown) {
    if (error instanceof GoogleWorkspaceReconnectError) {
      await connRepo.markReconnectRequired(userId, error.message);
      throw new AppException(401, error.message);
    }
    throw error;
  }

  const uniqueIds = Array.from(
    new Set(input.files.map((candidate) => candidate.external_file_id)),
  );
  const validatedMetas = [];
  for (const externalFileId of uniqueIds) {
    let meta;
    try {
      meta = await oauth.getFileMetadata(accessToken, externalFileId);
    } catch (error: unknown) {
      if (error instanceof GoogleDriveAccessError) {
        throw new AppException(403, error.message);
      }
      if (error instanceof GoogleDriveNotFoundError) {
        throw new AppException(404, error.message);
      }
      throw error;
    }

    if (!SUPPORTED_DRIVE_MIMES.has(meta.mimeType)) {
      throw new AppException(
        400,
        `File "${meta.name}" belum didukung. Saat ini pilih Google Sheets atau Google Docs.`,
      );
    }
    validatedMetas.push(meta);
  }

  const linked: GoogleDriveFileRowDto[] = [];
  for (const meta of validatedMetas) {
    const row = await filesRepo.upsert({
      user_id: userId,
      workspace_id: input.workspace_id,
      external_file_id: meta.id,
      file_name: meta.name,
      mime_type: meta.mimeType,
      web_view_link: meta.webViewLink,
      remote_modified_at: meta.modifiedTime,
      sync_status: 'pending',
    });

    await syncQueue.enqueueSyncGoogleFile({
      google_drive_file_id: row.id,
      user_id: userId,
      workspace_id: input.workspace_id,
    });

    await audit.recordAuditLog({
      user_id: userId,
      workspace_id: input.workspace_id,
      entity_type: 'google_drive_file',
      entity_id: row.id,
      event: 'google_file_linked',
      metadata: {
        workspace_id: input.workspace_id,
        file_name: row.file_name,
        mime_type: row.mime_type,
      },
    });
    linked.push(row);
  }

  return linked;
}

export async function triggerGoogleDriveFileSync(
  userId: string,
  workspaceId: string,
  fileId: string,
  filesRepo: GoogleDriveFilesRepository = supabaseGoogleDriveFilesRepository,
  connRepo: GoogleWorkspaceConnectionRepository = supabaseGoogleWorkspaceConnectionRepository,
  syncQueue: GoogleFileSyncQueue = defaultSyncQueue,
): Promise<{ readonly job_id: string; readonly status: 'queued' | 'already_queued' }> {
  const connection = await connRepo.find(userId);
  if (
    connection === null ||
    connection.needs_reconnect ||
    !hasOnlyDriveFileWorkspaceScope(connection.granted_scopes)
  ) {
    throw new AppException(400, 'Koneksi Google Workspace perlu dihubungkan ulang.');
  }
  const file = await filesRepo.findById(fileId, userId, workspaceId);
  if (file === null) {
    throw new AppException(404, 'File Google Drive tertaut tidak ditemukan.');
  }
  const { job, alreadyQueued } = await syncQueue.enqueueSyncGoogleFile({
    google_drive_file_id: file.id,
    user_id: userId,
    workspace_id: workspaceId,
  });
  if (!alreadyQueued) {
    await filesRepo.updateSyncState(file.id, userId, workspaceId, {
      sync_status: 'pending',
      last_sync_error: null,
    });
  }
  return {
    job_id: job.id,
    status: alreadyQueued ? 'already_queued' : 'queued',
  };
}

export async function unlinkGoogleDriveFile(
  userId: string,
  workspaceId: string,
  fileId: string,
  filesRepo: GoogleDriveFilesRepository = supabaseGoogleDriveFilesRepository,
  audit: AuditRecorder = supabaseApprovalsRepository,
): Promise<void> {
  const existing = await filesRepo.findById(fileId, userId, workspaceId);
  if (existing === null) {
    throw new AppException(404, 'File Google Drive tertaut tidak ditemukan.');
  }
  const deleted = await filesRepo.deleteById(fileId, userId, workspaceId);
  if (!deleted) {
    return;
  }
  await audit.recordAuditLog({
    user_id: userId,
    workspace_id: workspaceId,
    entity_type: 'google_drive_file',
    entity_id: fileId,
    event: 'google_file_unlinked',
    metadata: {
      workspace_id: workspaceId,
      file_name: existing.file_name,
    },
  });
}
