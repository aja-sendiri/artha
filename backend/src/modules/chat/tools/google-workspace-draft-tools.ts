import { tool } from 'ai';
import { z } from 'zod';
import { AppException } from '../../../exceptions/app-exception.js';
import { decryptSecret } from '../../../lib/crypto.js';
import { getDocument } from '../../../lib/google-docs-api.js';
import { GOOGLE_DOC_MIME, GOOGLE_SHEET_MIME } from '../../../lib/google-drive-api.js';
import {
  GoogleWorkspaceReconnectError,
  hasOnlyDriveFileWorkspaceScope,
  refreshWorkspaceAccessToken,
} from '../../../lib/google-oauth.js';
import { getSheetValues, isValidSheetRange, type SheetCellValue } from '../../../lib/google-sheets-api.js';
import type {
  ActionDraftRowDto,
  ApprovalActionType,
  ApprovalsRepository,
} from '../../approvals/approvals.dto.js';
import type {
  GoogleDriveFilesRepository,
  GoogleWorkspaceConnectionRepository,
} from '../../google-workspace/google-workspace.dto.js';
import type { AgentMode } from '../chat-policies.dto.js';
import { buildDraftToolResult, isApprovedLikeStatus } from './draft-tool.helpers.js';
import type { GoogleWorkspaceReadClient } from './google-workspace-tools.js';

const cellValueSchema: z.ZodType<SheetCellValue> = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);
const rowsSchema = z.array(z.array(cellValueSchema)).min(1).max(100);

export interface GoogleWorkspaceDraftToolContext {
  readonly userId: string;
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly messageId: string;
  readonly runId: string;
  readonly mode?: AgentMode | undefined;
  readonly approvalsRepo: ApprovalsRepository;
  readonly connRepo: GoogleWorkspaceConnectionRepository;
  readonly filesRepo: GoogleDriveFilesRepository;
  readonly readClient?: Pick<GoogleWorkspaceReadClient, 'refreshAccessToken' | 'getSheetValues' | 'getDocument'> | undefined;
  readonly decryptToken?: ((encrypted: string) => string) | undefined;
}

const defaultReadClient = {
  refreshAccessToken: refreshWorkspaceAccessToken,
  getSheetValues,
  getDocument,
};

async function persistManualOnlyDraft(
  ctx: GoogleWorkspaceDraftToolContext,
  actionType: ApprovalActionType,
  title: string,
  summary: string | null,
  payload: Record<string, unknown>,
  toolCallId: string,
  previewWarning: string | null = null,
) {
  if ((ctx.mode ?? 'manual') === 'plan') {
    return {
      ok: false,
      error: 'Mode Plan hanya menyusun rencana tanpa membuat draf aksi Google Workspace.',
    };
  }
  const safeCallId = toolCallId.trim() === '' ? 'default' : toolCallId.trim();
  const idempotencyKey = `${ctx.runId}:${safeCallId}`;
  const existing = await ctx.approvalsRepo.findByIdempotencyKey(
    idempotencyKey,
    ctx.userId,
    ctx.workspaceId,
  );
  if (existing !== null) {
    return buildDraftToolResult(
      existing,
      true,
      isApprovedLikeStatus(existing.status),
      'Draf aksi Google Workspace ini sudah pernah dibuat sebelumnya.',
    );
  }

  const trimmedSummary = summary?.trim() ?? '';
  const mergedSummary =
    previewWarning === null
      ? summary
      : trimmedSummary === ''
        ? previewWarning
        : `${trimmedSummary}\n${previewWarning}`;

  let created: ActionDraftRowDto;
  try {
    created = await ctx.approvalsRepo.create(
      {
        action_type: actionType,
        title,
        summary: mergedSummary,
        payload,
        confidence_score: null,
        total_amount: null,
        idempotency_key: idempotencyKey,
        duplicate_warning: null,
        session_id: ctx.sessionId,
        message_id: ctx.messageId,
        agent_run_id: ctx.runId,
      },
      ctx.userId,
      ctx.workspaceId,
    );
  } catch (error: unknown) {
    if (error instanceof AppException && error.statusCode === 409) {
      const raced = await ctx.approvalsRepo.findByIdempotencyKey(
        idempotencyKey,
        ctx.userId,
        ctx.workspaceId,
      );
      if (raced !== null) {
        return buildDraftToolResult(
          raced,
          true,
          isApprovedLikeStatus(raced.status),
          'Draf aksi Google Workspace ini sudah pernah dibuat sebelumnya.',
        );
      }
    }
    throw error;
  }

  await ctx.approvalsRepo.notifyPendingReview?.(created);
  const message =
    previewWarning === null
      ? 'Draf aksi Google Workspace dibuat dengan status pending_review dan wajib disetujui manual.'
      : `Draf aksi Google Workspace dibuat dengan status pending_review dan wajib disetujui manual. Peringatan: ${previewWarning}`;
  const result = buildDraftToolResult(created, false, false, message);
  return previewWarning === null ? result : { ...result, warning: previewWarning };
}

type TokenResult =
  | { readonly ok: true; readonly token: string }
  | { readonly ok: false; readonly error: string };

async function getOptionalAccessToken(ctx: GoogleWorkspaceDraftToolContext): Promise<TokenResult> {
  try {
    const conn = await ctx.connRepo.find(ctx.userId);
    if (conn === null) {
      return { ok: false, error: 'Koneksi Google Workspace belum tersedia.' };
    }
    if (conn.needs_reconnect || !hasOnlyDriveFileWorkspaceScope(conn.granted_scopes)) {
      return { ok: false, error: 'Koneksi Google Workspace perlu dihubungkan ulang.' };
    }
    const client = ctx.readClient ?? defaultReadClient;
    const decryptToken = ctx.decryptToken ?? decryptSecret;
    const token = await client.refreshAccessToken(decryptToken(conn.refresh_token_encrypted));
    return { ok: true, token };
  } catch (error: unknown) {
    return {
      ok: false,
      error:
        error instanceof GoogleWorkspaceReconnectError
          ? error.message
          : 'Gagal menyegarkan token Google Workspace.',
    };
  }
}

export function createGoogleWorkspaceDraftTools(ctx: GoogleWorkspaceDraftToolContext) {
  const client = ctx.readClient ?? defaultReadClient;

  const draft_google_sheet_create = tool({
    description:
      'Membuat draf untuk membuat file Google Sheets BARU (hanya bila pengguna meminta file baru). Wajib menunggu persetujuan manual pengguna.',
    inputSchema: z.object({
      title: z.string().trim().min(1).max(200),
      sheet_title: z.string().trim().min(1).max(100).optional(),
      initial_rows: z.array(z.array(cellValueSchema)).max(100).optional(),
      summary: z.string().trim().max(1000).optional(),
    }),
    execute: async (input, options) =>
      persistManualOnlyDraft(
        ctx,
        'google_sheet_create',
        `Buat Google Sheets: ${input.title}`,
        input.summary ?? null,
        {
          title: input.title,
          sheet_title: input.sheet_title ?? 'Sheet1',
          initial_rows: input.initial_rows ?? [],
        },
        options.toolCallId,
      ),
  });

  const draft_google_sheet_append_rows = tool({
    description:
      'Membuat draf untuk menambahkan baris LANGSUNG ke file Google Sheets asli yang sudah ditautkan pengguna (mode RAW aman dari formula injection). Wajib disetujui manual.',
    inputSchema: z.object({
      external_file_id: z.string().trim().min(1).max(255),
      range: z.string().trim().min(1).max(150),
      rows: rowsSchema,
      summary: z.string().trim().max(1000).optional(),
    }),
    execute: async (input, options) => {
      if (!isValidSheetRange(input.range)) {
        return { ok: false, error: 'Format range Google Sheets tidak valid.' };
      }
      const linked = await ctx.filesRepo.findByExternalId(
        input.external_file_id,
        ctx.userId,
        ctx.workspaceId,
      );
      if (linked === null || linked.mime_type !== GOOGLE_SHEET_MIME) {
        return { ok: false, error: 'Google Sheets ini belum ditautkan pada workspace aktif.' };
      }
      return persistManualOnlyDraft(
        ctx,
        'google_sheet_append_rows',
        `Tambah ${input.rows.length} baris ke ${linked.file_name}`,
        input.summary ?? null,
        {
          external_file_id: linked.external_file_id,
          file_name: linked.file_name,
          web_view_link: linked.web_view_link,
          range: input.range,
          rows: input.rows,
        },
        options.toolCallId,
      );
    },
  });

  const draft_google_sheet_update_range = tool({
    description:
      'Membuat draf untuk mengubah sel LANGSUNG pada file Google Sheets asli yang sudah ditautkan pengguna (mode RAW aman). Menyimpan nilai lama untuk pratinjau diff sebelum disetujui manual.',
    inputSchema: z.object({
      external_file_id: z.string().trim().min(1).max(255),
      range: z.string().trim().min(1).max(150),
      values: rowsSchema,
      summary: z.string().trim().max(1000).optional(),
    }),
    execute: async (input, options) => {
      if (!isValidSheetRange(input.range)) {
        return { ok: false, error: 'Format range Google Sheets tidak valid.' };
      }
      const linked = await ctx.filesRepo.findByExternalId(
        input.external_file_id,
        ctx.userId,
        ctx.workspaceId,
      );
      if (linked === null || linked.mime_type !== GOOGLE_SHEET_MIME) {
        return { ok: false, error: 'Google Sheets ini belum ditautkan pada workspace aktif.' };
      }
      let beforeValues: readonly (readonly SheetCellValue[])[] = [];
      let previewWarning: string | null = null;
      const tokenResult = await getOptionalAccessToken(ctx);
      if (tokenResult.ok) {
        try {
          const current = await client.getSheetValues(tokenResult.token, linked.external_file_id, input.range);
          beforeValues = current.values;
        } catch {
          beforeValues = [];
          previewWarning = 'Nilai sebelumnya tidak dapat dimuat dari Google Sheets.';
        }
      } else {
        previewWarning = `Nilai sebelumnya tidak dapat dimuat: ${tokenResult.error}`;
      }
      return persistManualOnlyDraft(
        ctx,
        'google_sheet_update_range',
        `Ubah sel ${input.range} di ${linked.file_name}`,
        input.summary ?? null,
        {
          external_file_id: linked.external_file_id,
          file_name: linked.file_name,
          web_view_link: linked.web_view_link,
          range: input.range,
          before_values: beforeValues,
          values: input.values,
        },
        options.toolCallId,
        previewWarning,
      );
    },
  });

  const draft_google_doc_create = tool({
    description:
      'Membuat draf untuk membuat file Google Docs BARU (hanya bila pengguna meminta dokumen baru). Wajib menunggu persetujuan manual pengguna.',
    inputSchema: z.object({
      title: z.string().trim().min(1).max(200),
      content: z.string().max(100_000).optional(),
      summary: z.string().trim().max(1000).optional(),
    }),
    execute: async (input, options) =>
      persistManualOnlyDraft(
        ctx,
        'google_doc_create',
        `Buat Google Docs: ${input.title}`,
        input.summary ?? null,
        {
          title: input.title,
          content: input.content ?? '',
        },
        options.toolCallId,
      ),
  });

  const draft_google_doc_edit_text = tool({
    description:
      'Membuat draf untuk menyisipkan atau mengganti teks LANGSUNG pada file Google Docs asli yang sudah ditautkan pengguna. Menggunakan revision_id agar aman dari konflik edit manual.',
    inputSchema: z.object({
      external_file_id: z.string().trim().min(1).max(255),
      edit_mode: z.enum(['append', 'replace']),
      text: z.string().min(1).max(50_000),
      find_text: z.string().min(1).max(5_000).optional(),
      match_case: z.boolean().optional(),
      summary: z.string().trim().max(1000).optional(),
    }),
    execute: async (input, options) => {
      if (input.edit_mode === 'replace' && (!input.find_text || input.find_text.trim() === '')) {
        return { ok: false, error: 'find_text wajib diisi saat menggunakan mode replace.' };
      }
      const linked = await ctx.filesRepo.findByExternalId(
        input.external_file_id,
        ctx.userId,
        ctx.workspaceId,
      );
      if (linked === null || linked.mime_type !== GOOGLE_DOC_MIME) {
        return { ok: false, error: 'Google Docs ini belum ditautkan pada workspace aktif.' };
      }
      let revisionId: string | null = null;
      let previewWarning: string | null = null;
      const tokenResult = await getOptionalAccessToken(ctx);
      if (tokenResult.ok) {
        try {
          const doc = await client.getDocument(tokenResult.token, linked.external_file_id);
          revisionId = doc.revisionId;
        } catch {
          revisionId = null;
          previewWarning = 'revision_id tidak dapat dimuat dari Google Docs (tanpa perlindungan konflik).';
        }
      } else {
        previewWarning = `revision_id tidak dapat dimuat (tanpa perlindungan konflik): ${tokenResult.error}`;
      }
      return persistManualOnlyDraft(
        ctx,
        'google_doc_edit_text',
        `Edit Google Docs: ${linked.file_name}`,
        input.summary ?? null,
        {
          external_file_id: linked.external_file_id,
          file_name: linked.file_name,
          web_view_link: linked.web_view_link,
          edit_mode: input.edit_mode,
          text: input.text,
          ...(input.find_text !== undefined ? { find_text: input.find_text } : {}),
          match_case: input.match_case ?? false,
          revision_id: revisionId,
        },
        options.toolCallId,
        previewWarning,
      );
    },
  });

  return {
    draft_google_sheet_create,
    draft_google_sheet_append_rows,
    draft_google_sheet_update_range,
    draft_google_doc_create,
    draft_google_doc_edit_text,
  };
}
