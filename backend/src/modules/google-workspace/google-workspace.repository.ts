import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { nullableTimestampSchema, timestampSchema } from '../../lib/db-helpers.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import type {
  GoogleDriveFileRowDto,
  GoogleDriveFilesRepository,
  GoogleWorkspaceConnectionDto,
  GoogleWorkspaceConnectionRepository,
  UpdateGoogleWorkspaceSettingsDto,
  UpsertGoogleDriveFileInput,
} from './google-workspace.dto.js';

const CONNECTION_COLUMNS =
  'email, refresh_token_encrypted, granted_scopes, target_workspace_id, needs_reconnect, last_error';

const DRIVE_FILE_COLUMNS =
  'id, user_id, workspace_id, context_file_id, external_file_id, file_name, mime_type, web_view_link, remote_modified_at, sync_status, last_synced_at, last_sync_error, created_at, updated_at';

const connectionRowSchema = z.object({
  email: z.string(),
  refresh_token_encrypted: z.string(),
  granted_scopes: z.array(z.string()).default([]),
  target_workspace_id: z.string().nullable().default(null),
  needs_reconnect: z.boolean().default(false),
  last_error: z.string().nullable().default(null),
});

const driveFileRowSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  workspace_id: z.string(),
  context_file_id: z.string().nullable(),
  external_file_id: z.string(),
  file_name: z.string(),
  mime_type: z.string(),
  web_view_link: z.string().nullable(),
  remote_modified_at: nullableTimestampSchema,
  sync_status: z.enum(['synced', 'pending', 'access_revoked', 'not_found', 'error']),
  last_synced_at: nullableTimestampSchema,
  last_sync_error: z.string().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

function parseConnection(raw: unknown): GoogleWorkspaceConnectionDto {
  const parsed = connectionRowSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppException(500, 'Data koneksi Google Workspace tidak valid.');
  }
  return parsed.data;
}

function parseDriveFile(raw: unknown): GoogleDriveFileRowDto {
  const parsed = driveFileRowSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppException(500, 'Data file Google Drive tidak valid.');
  }
  return parsed.data;
}

export const supabaseGoogleWorkspaceConnectionRepository: GoogleWorkspaceConnectionRepository = {
  async find(userId) {
    const { data, error } = await getSupabaseAdmin()
      .from('google_workspace_connections')
      .select(CONNECTION_COLUMNS)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      console.error('Failed to find google_workspace_connections:', error.message);
      throw new AppException(500, 'Gagal memuat status Google Workspace.');
    }
    return data === null ? null : parseConnection(data);
  },

  async save(userId, connection) {
    const { error } = await getSupabaseAdmin()
      .from('google_workspace_connections')
      .upsert(
        {
          user_id: userId,
          email: connection.email,
          refresh_token_encrypted: connection.refresh_token_encrypted,
          granted_scopes: [...connection.granted_scopes],
          target_workspace_id: connection.target_workspace_id,
          needs_reconnect: connection.needs_reconnect,
          last_error: connection.last_error,
        },
        { onConflict: 'user_id' },
      );
    if (error) {
      console.error('Failed to save google_workspace_connections:', error.message);
      throw new AppException(500, 'Gagal menyimpan koneksi Google Workspace.');
    }
  },

  async updateSettings(userId, settings: UpdateGoogleWorkspaceSettingsDto) {
    const patch: Record<string, unknown> = {};
    if (settings.target_workspace_id !== undefined) {
      patch.target_workspace_id = settings.target_workspace_id;
    }
    if (Object.keys(patch).length === 0) {
      return this.find(userId);
    }
    const { data, error } = await getSupabaseAdmin()
      .from('google_workspace_connections')
      .update(patch)
      .eq('user_id', userId)
      .select(CONNECTION_COLUMNS)
      .maybeSingle();
    if (error) {
      console.error('Failed to update google_workspace_connections:', error.message);
      throw new AppException(500, 'Gagal memperbarui pengaturan Google Workspace.');
    }
    return data === null ? null : parseConnection(data);
  },

  async markReconnectRequired(userId, errorMessage) {
    const { error } = await getSupabaseAdmin()
      .from('google_workspace_connections')
      .update({ needs_reconnect: true, last_error: errorMessage.slice(0, 300) })
      .eq('user_id', userId);
    if (error) {
      console.error('Failed to mark google_workspace_connections reconnect:', error.message);
    }
  },

  async remove(userId) {
    const { error } = await getSupabaseAdmin()
      .from('google_workspace_connections')
      .delete()
      .eq('user_id', userId);
    if (error) {
      console.error('Failed to delete google_workspace_connections:', error.message);
      throw new AppException(500, 'Gagal memutuskan koneksi Google Workspace.');
    }
  },
};

export const supabaseGoogleDriveFilesRepository: GoogleDriveFilesRepository = {
  async list(userId, workspaceId) {
    const { data, error } = await getSupabaseAdmin()
      .from('google_drive_files')
      .select(DRIVE_FILE_COLUMNS)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .order('updated_at', { ascending: false });
    if (error) {
      console.error('Failed to list google_drive_files:', error.message);
      throw new AppException(500, 'Gagal memuat daftar file Google Drive.');
    }
    return (data ?? []).map(parseDriveFile);
  },

  async findById(id, userId, workspaceId) {
    let query = getSupabaseAdmin()
      .from('google_drive_files')
      .select(DRIVE_FILE_COLUMNS)
      .eq('id', id)
      .eq('user_id', userId);
    if (workspaceId !== undefined) {
      query = query.eq('workspace_id', workspaceId);
    }
    const { data, error } = await query.maybeSingle();
    if (error) {
      console.error('Failed to find google_drive_files by id:', error.message);
      throw new AppException(500, 'Gagal memuat data file Google Drive.');
    }
    return data === null ? null : parseDriveFile(data);
  },

  async findByExternalId(externalFileId, userId, workspaceId) {
    const { data, error } = await getSupabaseAdmin()
      .from('google_drive_files')
      .select(DRIVE_FILE_COLUMNS)
      .eq('external_file_id', externalFileId)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();
    if (error) {
      console.error('Failed to find google_drive_files by external id:', error.message);
      throw new AppException(500, 'Gagal memuat data file Google Drive.');
    }
    return data === null ? null : parseDriveFile(data);
  },

  async findByContextFileId(contextFileId, userId, workspaceId) {
    const { data, error } = await getSupabaseAdmin()
      .from('google_drive_files')
      .select(DRIVE_FILE_COLUMNS)
      .eq('context_file_id', contextFileId)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();
    if (error) {
      console.error('Failed to find google_drive_files by context_file_id:', error.message);
      throw new AppException(500, 'Gagal memuat data file Google Drive.');
    }
    return data === null ? null : parseDriveFile(data);
  },

  async upsert(input: UpsertGoogleDriveFileInput) {
    const { data, error } = await getSupabaseAdmin()
      .from('google_drive_files')
      .upsert(
        {
          user_id: input.user_id,
          workspace_id: input.workspace_id,
          external_file_id: input.external_file_id,
          file_name: input.file_name,
          mime_type: input.mime_type,
          web_view_link: input.web_view_link,
          remote_modified_at: input.remote_modified_at,
          sync_status: input.sync_status,
          last_sync_error: null,
        },
        { onConflict: 'user_id,workspace_id,external_file_id' },
      )
      .select(DRIVE_FILE_COLUMNS)
      .single();
    if (error) {
      console.error('Failed to upsert google_drive_files:', error.message);
      throw new AppException(500, 'Gagal menautkan file Google Drive.');
    }
    return parseDriveFile(data);
  },

  async updateSyncState(id, userId, workspaceId, patch) {
    const updateData: Record<string, unknown> = {
      sync_status: patch.sync_status,
      last_sync_error: patch.last_sync_error,
    };
    if (patch.context_file_id !== undefined) updateData.context_file_id = patch.context_file_id;
    if (patch.file_name !== undefined) updateData.file_name = patch.file_name;
    if (patch.web_view_link !== undefined) updateData.web_view_link = patch.web_view_link;
    if (patch.remote_modified_at !== undefined) {
      updateData.remote_modified_at = patch.remote_modified_at;
    }
    if (patch.last_synced_at !== undefined) updateData.last_synced_at = patch.last_synced_at;

    const { data, error } = await getSupabaseAdmin()
      .from('google_drive_files')
      .update(updateData)
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .select(DRIVE_FILE_COLUMNS)
      .maybeSingle();
    if (error) {
      console.error('Failed to update google_drive_files sync state:', error.message);
      throw new AppException(500, 'Gagal memperbarui status sinkronisasi file.');
    }
    return data === null ? null : parseDriveFile(data);
  },

  async deleteById(id, userId, workspaceId) {
    const { data, error } = await getSupabaseAdmin()
      .from('google_drive_files')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .select('id');
    if (error) {
      console.error('Failed to delete google_drive_files:', error.message);
      throw new AppException(500, 'Gagal melepas tautan file Google Drive.');
    }
    return (data?.length ?? 0) > 0;
  },
};
