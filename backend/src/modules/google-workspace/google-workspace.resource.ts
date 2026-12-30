import { isGoogleConfigured } from '../../lib/google-oauth.js';
import type {
  GoogleDriveFileRowDto,
  GoogleDriveSyncStatus,
  GoogleWorkspaceConnectionDto,
} from './google-workspace.dto.js';

export interface GoogleWorkspaceStatusResource {
  readonly configured: boolean;
  readonly connected: boolean;
  readonly email: string | null;
  readonly target_workspace_id: string | null;
  readonly needs_reconnect: boolean;
  readonly last_error: string | null;
}

export interface GoogleDriveFileResource {
  readonly id: string;
  readonly workspace_id: string;
  readonly context_file_id: string | null;
  readonly external_file_id: string;
  readonly file_name: string;
  readonly mime_type: string;
  readonly web_view_link: string | null;
  readonly remote_modified_at: string | null;
  readonly sync_status: GoogleDriveSyncStatus;
  readonly last_synced_at: string | null;
  readonly last_sync_error: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export function toGoogleWorkspaceStatusResource(
  connection: GoogleWorkspaceConnectionDto | null,
): GoogleWorkspaceStatusResource {
  return {
    configured: isGoogleConfigured(),
    connected: connection !== null,
    email: connection?.email ?? null,
    target_workspace_id: connection?.target_workspace_id ?? null,
    needs_reconnect: connection?.needs_reconnect ?? false,
    last_error: connection?.last_error ?? null,
  };
}

export function toGoogleDriveFileResource(
  row: GoogleDriveFileRowDto,
): GoogleDriveFileResource {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    context_file_id: row.context_file_id,
    external_file_id: row.external_file_id,
    file_name: row.file_name,
    mime_type: row.mime_type,
    web_view_link: row.web_view_link,
    remote_modified_at: row.remote_modified_at,
    sync_status: row.sync_status,
    last_synced_at: row.last_synced_at,
    last_sync_error: row.last_sync_error,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
