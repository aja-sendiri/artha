import { z } from 'zod';
import { decryptSecret } from '../../lib/crypto.js';
import {
  GOOGLE_DOC_MIME,
  GOOGLE_SHEET_MIME,
  GoogleDriveAccessError,
  GoogleDriveNotFoundError,
  MARKDOWN_MIME,
  XLSX_MIME,
  exportDriveFile,
  getDriveFileMetadata,
} from '../../lib/google-drive-api.js';
import {
  GoogleWorkspaceReconnectError,
  hasOnlyDriveFileWorkspaceScope,
  refreshWorkspaceAccessToken,
} from '../../lib/google-oauth.js';
import type { ApprovalsRepository } from '../../modules/approvals/approvals.dto.js';
import { supabaseApprovalsRepository } from '../../modules/approvals/approvals.repository.js';
import type { ContextSourceType, ContextsRepository } from '../../modules/contexts/contexts.dto.js';
import { parseContextLocally } from '../../modules/contexts/contexts.parser.js';
import { supabaseContextsRepository } from '../../modules/contexts/contexts.repository.js';
import {
  buildContextStoragePath,
  computeSha256Hex,
} from '../../modules/contexts/contexts.service.js';
import type {
  GoogleDriveFilesRepository,
  GoogleWorkspaceConnectionRepository,
} from '../../modules/google-workspace/google-workspace.dto.js';
import {
  supabaseGoogleDriveFilesRepository,
  supabaseGoogleWorkspaceConnectionRepository,
} from '../../modules/google-workspace/google-workspace.repository.js';
import { sanitizeJobError } from '../postgres-job-queue.js';
import type { JobHandler } from '../worker-runner.js';

const payloadSchema = z.object({
  google_drive_file_id: z.uuid(),
  user_id: z.uuid(),
  workspace_id: z.uuid(),
});

export interface SyncGoogleFileDriveClient {
  refreshAccessToken(refreshToken: string): Promise<string>;
  getFileMetadata: typeof getDriveFileMetadata;
  exportDriveFile: typeof exportDriveFile;
}

const defaultDriveClient: SyncGoogleFileDriveClient = {
  refreshAccessToken: refreshWorkspaceAccessToken,
  getFileMetadata: getDriveFileMetadata,
  exportDriveFile,
};

function resolveExportSpec(
  mimeType: string,
  fileName: string,
): {
  readonly targetMimeType: string;
  readonly sourceType: ContextSourceType;
  readonly snapshotName: string;
} | null {
  const safeBase = fileName.trim() === '' ? 'google-file' : fileName.trim();
  if (mimeType === GOOGLE_SHEET_MIME) {
    const name = safeBase.toLowerCase().endsWith('.xlsx') ? safeBase : `${safeBase}.xlsx`;
    return { targetMimeType: XLSX_MIME, sourceType: 'xlsx', snapshotName: name };
  }
  if (mimeType === GOOGLE_DOC_MIME) {
    const name = safeBase.toLowerCase().endsWith('.md') ? safeBase : `${safeBase}.md`;
    return { targetMimeType: MARKDOWN_MIME, sourceType: 'chat_text', snapshotName: name };
  }
  return null;
}

export interface SyncGoogleFileDependencies {
  readonly connRepo?: GoogleWorkspaceConnectionRepository | undefined;
  readonly filesRepo?: GoogleDriveFilesRepository | undefined;
  readonly contextsRepo?: ContextsRepository | undefined;
  readonly drive?: SyncGoogleFileDriveClient | undefined;
  readonly audit?: Pick<ApprovalsRepository, 'recordAuditLog'> | undefined;
  readonly decryptToken?: ((encrypted: string) => string) | undefined;
  readonly now?: (() => Date) | undefined;
}

export function createSyncGoogleFileJobHandler(
  deps: SyncGoogleFileDependencies = {},
): JobHandler {
  const connRepo = deps.connRepo ?? supabaseGoogleWorkspaceConnectionRepository;
  const filesRepo = deps.filesRepo ?? supabaseGoogleDriveFilesRepository;
  const contextsRepo = deps.contextsRepo ?? supabaseContextsRepository;
  const drive = deps.drive ?? defaultDriveClient;
  const audit = deps.audit ?? supabaseApprovalsRepository;
  const decryptToken = deps.decryptToken ?? decryptSecret;
  const now = deps.now ?? (() => new Date());

  return async ({ job, signal }) => {
    const parsed = payloadSchema.safeParse(job.payload);
    if (!parsed.success) {
      throw new Error('Invalid sync_google_file job payload.');
    }

    const { google_drive_file_id: fileId, user_id: userId, workspace_id: workspaceId } =
      parsed.data;
    const record = await filesRepo.findById(fileId, userId, workspaceId);
    if (record === null) {
      return;
    }

    const connection = await connRepo.find(userId);
    if (
      connection === null ||
      connection.needs_reconnect ||
      !hasOnlyDriveFileWorkspaceScope(connection.granted_scopes)
    ) {
      await filesRepo.updateSyncState(record.id, userId, workspaceId, {
        sync_status: 'access_revoked',
        last_sync_error: 'Koneksi Google Workspace terputus atau perlu dihubungkan ulang.',
      });
      return;
    }

    let accessToken: string;
    try {
      accessToken = await drive.refreshAccessToken(
        decryptToken(connection.refresh_token_encrypted),
      );
    } catch (error: unknown) {
      if (error instanceof GoogleWorkspaceReconnectError) {
        await connRepo.markReconnectRequired(userId, error.message);
        await filesRepo.updateSyncState(record.id, userId, workspaceId, {
          sync_status: 'access_revoked',
          last_sync_error: error.message,
        });
        return;
      }
      await filesRepo.updateSyncState(record.id, userId, workspaceId, {
        sync_status: 'error',
        last_sync_error: sanitizeJobError(error, 200),
      });
      throw error;
    }

    signal.throwIfAborted();

    try {
      const meta = await drive.getFileMetadata(accessToken, record.external_file_id);
      const spec = resolveExportSpec(meta.mimeType, meta.name);
      if (spec === null) {
        await filesRepo.updateSyncState(record.id, userId, workspaceId, {
          sync_status: 'error',
          last_sync_error: 'Tipe file Google Drive belum didukung.',
        });
        return;
      }

      const bytes = await drive.exportDriveFile(
        accessToken,
        meta.id,
        spec.targetMimeType,
        meta.exportLinks,
      );
      const contentHash = await computeSha256Hex(bytes);
      const parsedSnapshot = await parseContextLocally({
        sourceType: spec.sourceType,
        fileName: spec.snapshotName,
        mimeType: spec.targetMimeType,
        bytes,
      });

      const existingSnapshot =
        record.context_file_id !== null
          ? await contextsRepo.findById(record.context_file_id, userId, workspaceId)
          : null;

      let contextFileId = existingSnapshot?.id ?? null;
      let createdSnapshot: { readonly id: string; readonly storagePath: string } | null = null;
      let obsoleteStoragePath: string | null = null;

      if (existingSnapshot !== null && contextsRepo.updateSnapshot !== undefined) {
        if (existingSnapshot.content_hash !== contentHash) {
          const newStoragePath = buildContextStoragePath(userId, workspaceId, spec.snapshotName);
          await contextsRepo.uploadToStorage(newStoragePath, bytes, spec.targetMimeType);
          try {
            await contextsRepo.updateSnapshot(existingSnapshot.id, userId, workspaceId, {
              file_name: spec.snapshotName,
              storage_path: newStoragePath,
              mime_type: spec.targetMimeType,
              file_size: bytes.byteLength,
              content_hash: contentHash,
              ai_status: parsedSnapshot.aiStatus,
              ai_extracted_json: parsedSnapshot.extractedJson,
              ai_confidence: parsedSnapshot.confidence,
              error_message: parsedSnapshot.errorMessage,
            });
            if (
              existingSnapshot.storage_path !== null &&
              existingSnapshot.storage_path !== newStoragePath
            ) {
              obsoleteStoragePath = existingSnapshot.storage_path;
            }
          } catch (error: unknown) {
            await contextsRepo.removeFromStorage(newStoragePath).catch(() => {});
            throw error;
          }
        }
      } else {
        const storagePath = buildContextStoragePath(userId, workspaceId, spec.snapshotName);
        await contextsRepo.uploadToStorage(storagePath, bytes, spec.targetMimeType);
        try {
          const created = await contextsRepo.create({
            user_id: userId,
            workspace_id: workspaceId,
            file_name: spec.snapshotName,
            source_type: spec.sourceType,
            storage_path: storagePath,
            mime_type: spec.targetMimeType,
            file_size: bytes.byteLength,
            content_hash: contentHash,
            scope: 'library',
            ai_status: parsedSnapshot.aiStatus,
            ai_extracted_json: parsedSnapshot.extractedJson,
            ai_confidence: parsedSnapshot.confidence,
            error_message: parsedSnapshot.errorMessage,
          });
          createdSnapshot = { id: created.id, storagePath };
          contextFileId = created.id;
        } catch (error: unknown) {
          await contextsRepo.removeFromStorage(storagePath).catch(() => {});
          throw error;
        }
      }

      const syncedAt = now().toISOString();
      try {
        await filesRepo.updateSyncState(record.id, userId, workspaceId, {
          context_file_id: contextFileId,
          file_name: meta.name,
          web_view_link: meta.webViewLink,
          remote_modified_at: meta.modifiedTime,
          sync_status: 'synced',
          last_synced_at: syncedAt,
          last_sync_error: null,
        });
      } catch (error: unknown) {
        if (createdSnapshot !== null) {
          await contextsRepo.deleteById(createdSnapshot.id, userId, workspaceId).catch(() => {});
          await contextsRepo.removeFromStorage(createdSnapshot.storagePath).catch(() => {});
        }
        throw error;
      }

      if (obsoleteStoragePath !== null) {
        await contextsRepo.removeFromStorage(obsoleteStoragePath).catch(() => {});
      }

      try {
        await audit.recordAuditLog({
          user_id: userId,
          workspace_id: workspaceId,
          entity_type: 'google_drive_file',
          entity_id: record.id,
          event: 'google_file_synced',
          metadata: {
            workspace_id: workspaceId,
            file_name: meta.name,
            context_file_id: contextFileId,
          },
        });
      } catch (auditError: unknown) {
        console.error(
          'Failed to write google_file_synced audit log:',
          auditError instanceof Error ? auditError.message : auditError,
        );
      }
    } catch (error: unknown) {
      if (error instanceof GoogleWorkspaceReconnectError) {
        await connRepo.markReconnectRequired(userId, error.message);
        await filesRepo.updateSyncState(record.id, userId, workspaceId, {
          sync_status: 'access_revoked',
          last_sync_error: error.message,
        });
        return;
      }
      if (error instanceof GoogleDriveAccessError) {
        await filesRepo.updateSyncState(record.id, userId, workspaceId, {
          sync_status: 'access_revoked',
          last_sync_error: error.message,
        });
        return;
      }
      if (error instanceof GoogleDriveNotFoundError) {
        await filesRepo.updateSyncState(record.id, userId, workspaceId, {
          sync_status: 'not_found',
          last_sync_error: error.message,
        });
        return;
      }
      await filesRepo.updateSyncState(record.id, userId, workspaceId, {
        sync_status: 'error',
        last_sync_error: sanitizeJobError(error, 200),
      });
      throw error;
    }
  };
}
