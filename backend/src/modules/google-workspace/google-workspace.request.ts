import type { Context } from 'hono';
import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import type {
  ConnectGoogleWorkspaceDto,
  LinkGoogleDriveFilesDto,
  UpdateGoogleWorkspaceSettingsDto,
} from './google-workspace.dto.js';

const MAX_LINK_FILES_PER_REQUEST = 10;

const idParamSchema = z.object({
  id: z.uuid('ID file Google Drive tidak valid.'),
});

const workspaceIdQuerySchema = z.object({
  workspace_id: z.uuid('ID workspace tidak valid.'),
});

const connectSchema = z.object({
  code: z.string().trim().min(1, 'Kode otorisasi Google wajib diisi.').max(2048),
  state: z.string().trim().min(1, 'State otorisasi tidak valid.').max(2048),
});

const updateSettingsSchema = z.object({
  target_workspace_id: z.uuid('ID workspace tidak valid.').nullable().optional(),
});

const linkFilesSchema = z.object({
  workspace_id: z.uuid('ID workspace tidak valid.'),
  files: z
    .array(
      z.object({
        external_file_id: z
          .string()
          .trim()
          .min(1, 'ID file Google Drive wajib diisi.')
          .max(255)
          .regex(/^[A-Za-z0-9_-]+$/, 'Format ID file Google Drive tidak valid.'),
        file_name: z.string().trim().min(1).max(255).optional(),
        mime_type: z.string().trim().min(1).max(150).optional(),
        web_view_link: z.url().max(1000).nullable().optional(),
      }),
    )
    .min(1, 'Pilih minimal satu file dari Google Drive.')
    .max(MAX_LINK_FILES_PER_REQUEST, `Maksimal ${MAX_LINK_FILES_PER_REQUEST} file sekali pilih.`),
});

async function readJsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new AppException(400, 'Format body JSON tidak valid.');
  }
}

export async function parseConnectBody(c: Context): Promise<ConnectGoogleWorkspaceDto> {
  const parsed = connectSchema.safeParse(await readJsonBody(c));
  if (!parsed.success) {
    throw new AppException(400, parsed.error.issues[0]?.message ?? 'Permintaan koneksi tidak valid.');
  }
  return parsed.data;
}

export async function parseUpdateSettingsBody(
  c: Context,
): Promise<UpdateGoogleWorkspaceSettingsDto> {
  const parsed = updateSettingsSchema.safeParse(await readJsonBody(c));
  if (!parsed.success) {
    throw new AppException(
      400,
      parsed.error.issues[0]?.message ?? 'Pengaturan Google Workspace tidak valid.',
    );
  }
  return parsed.data;
}

export async function parseLinkFilesBody(c: Context): Promise<LinkGoogleDriveFilesDto> {
  const parsed = linkFilesSchema.safeParse(await readJsonBody(c));
  if (!parsed.success) {
    throw new AppException(
      400,
      parsed.error.issues[0]?.message ?? 'Daftar file Google Drive tidak valid.',
    );
  }
  return parsed.data;
}

export function parseGoogleFileIdParam(c: Context): string {
  const parsed = idParamSchema.safeParse({ id: c.req.param('id') });
  if (!parsed.success) {
    throw new AppException(400, parsed.error.issues[0]?.message ?? 'ID file tidak valid.');
  }
  return parsed.data.id;
}

export function parseWorkspaceIdQuery(c: Context): string {
  const headerWorkspaceId = c.req.header('X-Workspace-Id')?.trim();
  const queryWorkspaceId = c.req.query('workspace_id')?.trim();
  const candidate = queryWorkspaceId || headerWorkspaceId || '';
  const parsed = workspaceIdQuerySchema.safeParse({ workspace_id: candidate });
  if (!parsed.success) {
    throw new AppException(400, 'Workspace aktif wajib dipilih.');
  }
  return parsed.data.workspace_id;
}
