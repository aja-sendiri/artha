import { z } from 'zod';
import { getJobQueue } from '../../jobs/job-queue.js';
import { decryptSecret } from '../../lib/crypto.js';
import {
  GoogleDocRevisionConflictError,
  batchUpdateDocument,
  createDocument,
  type GoogleDocEditRequest,
} from '../../lib/google-docs-api.js';
import {
  GOOGLE_DOC_MIME,
  GOOGLE_SHEET_MIME,
  GoogleDriveAccessError,
  GoogleDriveNotFoundError,
  findDriveFileByDraftId,
  tagDriveFileDraftId,
} from '../../lib/google-drive-api.js';
import {
  GoogleWorkspaceReconnectError,
  hasOnlyDriveFileWorkspaceScope,
  refreshWorkspaceAccessToken,
} from '../../lib/google-oauth.js';
import {
  appendSheetRows,
  createSpreadsheet,
  updateSheetRange,
  type SheetCellValue,
} from '../../lib/google-sheets-api.js';
import type {
  GoogleDriveFilesRepository,
  GoogleFileSyncQueue,
  GoogleWorkspaceConnectionRepository,
} from '../../modules/google-workspace/google-workspace.dto.js';
import {
  supabaseGoogleDriveFilesRepository,
  supabaseGoogleWorkspaceConnectionRepository,
} from '../../modules/google-workspace/google-workspace.repository.js';
import type { ExecutableDraftRow } from './execute-approval.dto.js';

const cellValueSchema: z.ZodType<SheetCellValue> = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);
const rowsSchema = z.array(z.array(cellValueSchema)).min(1).max(200);

const sheetCreatePayloadSchema = z.object({
  title: z.string().trim().min(1).max(200),
  sheet_title: z.string().trim().min(1).max(100).optional(),
  initial_rows: z.array(z.array(cellValueSchema)).max(200).optional(),
});

const sheetAppendPayloadSchema = z.object({
  external_file_id: z.string().trim().min(1).max(255),
  range: z.string().trim().min(1).max(150),
  rows: rowsSchema,
});

const sheetUpdatePayloadSchema = z.object({
  external_file_id: z.string().trim().min(1).max(255),
  range: z.string().trim().min(1).max(150),
  values: rowsSchema,
});

const docCreatePayloadSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().max(100_000).optional(),
});

const docEditPayloadSchema = z.object({
  external_file_id: z.string().trim().min(1).max(255),
  edit_mode: z.enum(['append', 'replace']),
  text: z.string().min(1).max(50_000),
  find_text: z.string().min(1).max(5_000).optional(),
  match_case: z.boolean().optional(),
  revision_id: z.string().nullable().optional(),
});

export interface GoogleWorkspaceExecutionClient {
  refreshAccessToken(refreshToken: string): Promise<string>;
  createSpreadsheet: typeof createSpreadsheet;
  appendSheetRows: typeof appendSheetRows;
  updateSheetRange: typeof updateSheetRange;
  createDocument: typeof createDocument;
  batchUpdateDocument: typeof batchUpdateDocument;
  findFileByDraftId?: typeof findDriveFileByDraftId | undefined;
  tagFileDraftId?: typeof tagDriveFileDraftId | undefined;
}

const defaultClient: GoogleWorkspaceExecutionClient = {
  refreshAccessToken: refreshWorkspaceAccessToken,
  createSpreadsheet,
  appendSheetRows,
  updateSheetRange,
  createDocument,
  batchUpdateDocument,
  findFileByDraftId: findDriveFileByDraftId,
  tagFileDraftId: tagDriveFileDraftId,
};

const defaultSyncQueue: GoogleFileSyncQueue = {
  async enqueueSyncGoogleFile(payload) {
    const queue = getJobQueue();
    if (queue.enqueueSyncGoogleFile === undefined) {
      throw new Error('sync_google_file queue adapter is not configured.');
    }
    return queue.enqueueSyncGoogleFile(payload);
  },
};

export interface ExecuteGoogleWorkspaceDeps {
  readonly connRepo?: GoogleWorkspaceConnectionRepository | undefined;
  readonly filesRepo?: GoogleDriveFilesRepository | undefined;
  readonly client?: GoogleWorkspaceExecutionClient | undefined;
  readonly syncQueue?: GoogleFileSyncQueue | undefined;
  readonly decryptToken?: ((encrypted: string) => string) | undefined;
}

export async function executeGoogleWorkspaceDraftAction(
  draft: ExecutableDraftRow,
  userId: string,
  workspaceId: string,
  deps: ExecuteGoogleWorkspaceDeps = {},
): Promise<{ readonly externalFileId: string; readonly googleDriveFileId: string | null }> {
  const connRepo = deps.connRepo ?? supabaseGoogleWorkspaceConnectionRepository;
  const filesRepo = deps.filesRepo ?? supabaseGoogleDriveFilesRepository;
  const client = deps.client ?? defaultClient;
  const syncQueue = deps.syncQueue ?? defaultSyncQueue;
  const decryptToken = deps.decryptToken ?? decryptSecret;

  const connection = await connRepo.find(userId);
  if (
    connection === null ||
    connection.needs_reconnect ||
    !hasOnlyDriveFileWorkspaceScope(connection.granted_scopes)
  ) {
    throw new Error(
      'Koneksi Google Workspace belum aktif atau perlu dihubungkan ulang di Pengaturan > Integrasi.',
    );
  }

  let accessToken: string;
  try {
    accessToken = await client.refreshAccessToken(
      decryptToken(connection.refresh_token_encrypted),
    );
  } catch (error: unknown) {
    if (error instanceof GoogleWorkspaceReconnectError) {
      await connRepo.markReconnectRequired(userId, error.message);
      throw new Error(error.message);
    }
    throw error;
  }

  const requireLinkedFile = async (
    externalFileId: string,
    expectedMimeType: string,
  ): Promise<string> => {
    const linked = await filesRepo.findByExternalId(externalFileId, userId, workspaceId);
    if (linked === null) {
      throw new Error(
        'File Google Drive tidak tertaut di workspace aktif. Tautkan ulang file sebelum menyetujui perubahan.',
      );
    }
    if (linked.mime_type !== expectedMimeType) {
      throw new Error('Jenis file Google Drive tertaut tidak sesuai dengan aksi draf.');
    }
    return linked.id;
  };

  const enqueueSyncSafely = async (googleDriveFileId: string): Promise<void> => {
    try {
      const { alreadyQueued } = await syncQueue.enqueueSyncGoogleFile({
        google_drive_file_id: googleDriveFileId,
        user_id: userId,
        workspace_id: workspaceId,
      });
      if (!alreadyQueued) {
        await filesRepo.updateSyncState(googleDriveFileId, userId, workspaceId, {
          sync_status: 'pending',
          last_sync_error: null,
        });
      }
    } catch (err: unknown) {
      console.error(
        JSON.stringify({
          scope: 'execute_google_workspace',
          operation: 'enqueue_sync',
          googleDriveFileId,
          message: err instanceof Error ? err.message : 'enqueue failed',
        }),
      );
    }
  };

  try {
    switch (draft.action_type) {
      case 'google_sheet_create': {
        const input = sheetCreatePayloadSchema.parse(draft.payload);
        const existingDrive =
          client.findFileByDraftId !== undefined
            ? await client.findFileByDraftId(accessToken, draft.id, GOOGLE_SHEET_MIME)
            : null;
        const created =
          existingDrive !== null
            ? {
                spreadsheetId: existingDrive.id,
                title: existingDrive.name,
                spreadsheetUrl:
                  existingDrive.webViewLink ??
                  `https://docs.google.com/spreadsheets/d/${existingDrive.id}/edit`,
              }
            : await client.createSpreadsheet(
                accessToken,
                input.title,
                input.sheet_title,
                input.initial_rows,
              );
        if (existingDrive === null && client.tagFileDraftId !== undefined) {
          await client.tagFileDraftId(accessToken, created.spreadsheetId, draft.id).catch((err) => {
            console.warn(
              JSON.stringify({
                scope: 'execute_google_workspace',
                operation: 'tag_draft_id',
                fileId: created.spreadsheetId,
                reason: err instanceof Error ? err.name : 'unknown',
              }),
            );
          });
        }
        const linked = await filesRepo.upsert({
          user_id: userId,
          workspace_id: workspaceId,
          external_file_id: created.spreadsheetId,
          file_name: created.title,
          mime_type: GOOGLE_SHEET_MIME,
          web_view_link: created.spreadsheetUrl,
          remote_modified_at: null,
          sync_status: 'pending',
        });
        await enqueueSyncSafely(linked.id);
        return { externalFileId: created.spreadsheetId, googleDriveFileId: linked.id };
      }

      case 'google_sheet_append_rows': {
        const input = sheetAppendPayloadSchema.parse(draft.payload);
        const googleDriveFileId = await requireLinkedFile(
          input.external_file_id,
          GOOGLE_SHEET_MIME,
        );
        await client.appendSheetRows(
          accessToken,
          input.external_file_id,
          input.range,
          input.rows,
        );
        await enqueueSyncSafely(googleDriveFileId);
        return { externalFileId: input.external_file_id, googleDriveFileId };
      }

      case 'google_sheet_update_range': {
        const input = sheetUpdatePayloadSchema.parse(draft.payload);
        const googleDriveFileId = await requireLinkedFile(
          input.external_file_id,
          GOOGLE_SHEET_MIME,
        );
        await client.updateSheetRange(
          accessToken,
          input.external_file_id,
          input.range,
          input.values,
        );
        await enqueueSyncSafely(googleDriveFileId);
        return { externalFileId: input.external_file_id, googleDriveFileId };
      }

      case 'google_doc_create': {
        const input = docCreatePayloadSchema.parse(draft.payload);
        const existingDrive =
          client.findFileByDraftId !== undefined
            ? await client.findFileByDraftId(accessToken, draft.id, GOOGLE_DOC_MIME)
            : null;
        const created =
          existingDrive !== null
            ? {
                documentId: existingDrive.id,
                title: existingDrive.name,
              }
            : await client.createDocument(accessToken, input.title, input.content);
        if (existingDrive === null && client.tagFileDraftId !== undefined) {
          await client.tagFileDraftId(accessToken, created.documentId, draft.id).catch((err) => {
            console.warn(
              JSON.stringify({
                scope: 'execute_google_workspace',
                operation: 'tag_draft_id',
                fileId: created.documentId,
                reason: err instanceof Error ? err.name : 'unknown',
              }),
            );
          });
        }
        const linked = await filesRepo.upsert({
          user_id: userId,
          workspace_id: workspaceId,
          external_file_id: created.documentId,
          file_name: created.title,
          mime_type: GOOGLE_DOC_MIME,
          web_view_link:
            existingDrive?.webViewLink ??
            `https://docs.google.com/document/d/${created.documentId}/edit`,
          remote_modified_at: null,
          sync_status: 'pending',
        });
        await enqueueSyncSafely(linked.id);
        return { externalFileId: created.documentId, googleDriveFileId: linked.id };
      }

      case 'google_doc_edit_text': {
        const input = docEditPayloadSchema.parse(draft.payload);
        const googleDriveFileId = await requireLinkedFile(
          input.external_file_id,
          GOOGLE_DOC_MIME,
        );
        let request: GoogleDocEditRequest;
        if (input.edit_mode === 'replace') {
          if (input.find_text === undefined || input.find_text.trim() === '') {
            throw new Error('Teks yang akan diganti (find_text) wajib diisi untuk mode replace.');
          }
          request = {
            replaceAllText: {
              containsText: {
                text: input.find_text,
                matchCase: input.match_case ?? false,
              },
              replaceText: input.text,
            },
          };
        } else {
          request = {
            insertText: {
              endOfSegmentLocation: {},
              text: `\n${input.text}`,
            },
          };
        }
        await client.batchUpdateDocument(
          accessToken,
          input.external_file_id,
          [request],
          input.revision_id,
        );
        await enqueueSyncSafely(googleDriveFileId);
        return { externalFileId: input.external_file_id, googleDriveFileId };
      }

      default:
        throw new Error(`Tipe aksi Google Workspace tidak didukung: ${draft.action_type}.`);
    }
  } catch (error: unknown) {
    if (
      error instanceof GoogleDocRevisionConflictError ||
      error instanceof GoogleDriveAccessError ||
      error instanceof GoogleDriveNotFoundError
    ) {
      throw new Error(error.message);
    }
    if (error instanceof GoogleWorkspaceReconnectError) {
      await connRepo.markReconnectRequired(userId, error.message);
      throw new Error(error.message);
    }
    throw error;
  }
}
