import type {
  EnqueueSyncGoogleFileResult,
  SyncGoogleFileJobPayload,
} from '../../jobs/job-queue.dto.js';
import type { DriveFileMetadata } from '../../lib/google-drive-api.js';
import type { GoogleGrant } from '../../lib/google-oauth.js';

export type GoogleDriveSyncStatus =
  | 'synced'
  | 'pending'
  | 'access_revoked'
  | 'not_found'
  | 'error';

export interface GoogleWorkspaceConnectionDto {
  readonly email: string;
  readonly refresh_token_encrypted: string;
  readonly granted_scopes: readonly string[];
  readonly target_workspace_id: string | null;
  readonly needs_reconnect: boolean;
  readonly last_error: string | null;
}

export interface GoogleDriveFileRowDto {
  readonly id: string;
  readonly user_id: string;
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

export interface ConnectGoogleWorkspaceDto {
  readonly code: string;
  readonly state: string;
}

export interface UpdateGoogleWorkspaceSettingsDto {
  readonly target_workspace_id?: string | null | undefined;
}

export interface LinkGoogleDriveFileInput {
  readonly external_file_id: string;
  readonly file_name?: string | undefined;
  readonly mime_type?: string | undefined;
  readonly web_view_link?: string | null | undefined;
}

export interface LinkGoogleDriveFilesDto {
  readonly workspace_id: string;
  readonly files: readonly LinkGoogleDriveFileInput[];
}

export interface UpsertGoogleDriveFileInput {
  readonly user_id: string;
  readonly workspace_id: string;
  readonly external_file_id: string;
  readonly file_name: string;
  readonly mime_type: string;
  readonly web_view_link: string | null;
  readonly remote_modified_at: string | null;
  readonly sync_status: GoogleDriveSyncStatus;
}

export interface GoogleWorkspaceConnectionRepository {
  find(userId: string): Promise<GoogleWorkspaceConnectionDto | null>;
  save(userId: string, connection: GoogleWorkspaceConnectionDto): Promise<void>;
  updateSettings(
    userId: string,
    settings: UpdateGoogleWorkspaceSettingsDto,
  ): Promise<GoogleWorkspaceConnectionDto | null>;
  markReconnectRequired(userId: string, errorMessage: string): Promise<void>;
  remove(userId: string): Promise<void>;
}

export interface GoogleDriveFilesRepository {
  list(userId: string, workspaceId: string): Promise<GoogleDriveFileRowDto[]>;
  findById(
    id: string,
    userId: string,
    workspaceId?: string,
  ): Promise<GoogleDriveFileRowDto | null>;
  findByExternalId(
    externalFileId: string,
    userId: string,
    workspaceId: string,
  ): Promise<GoogleDriveFileRowDto | null>;
  findByContextFileId(
    contextFileId: string,
    userId: string,
    workspaceId: string,
  ): Promise<GoogleDriveFileRowDto | null>;
  upsert(input: UpsertGoogleDriveFileInput): Promise<GoogleDriveFileRowDto>;
  updateSyncState(
    id: string,
    userId: string,
    workspaceId: string,
    patch: {
      readonly context_file_id?: string | null | undefined;
      readonly file_name?: string | undefined;
      readonly web_view_link?: string | null | undefined;
      readonly remote_modified_at?: string | null | undefined;
      readonly sync_status: GoogleDriveSyncStatus;
      readonly last_synced_at?: string | null | undefined;
      readonly last_sync_error: string | null;
    },
  ): Promise<GoogleDriveFileRowDto | null>;
  deleteById(id: string, userId: string, workspaceId: string): Promise<boolean>;
}

export interface GoogleWorkspaceOAuthClient {
  exchangeCode(code: string): Promise<GoogleGrant | null>;
  refreshAccessToken(refreshToken: string): Promise<string>;
  revokeToken(refreshToken: string): Promise<void>;
  getFileMetadata(accessToken: string, fileId: string): Promise<DriveFileMetadata>;
}

export interface GoogleFileSyncQueue {
  enqueueSyncGoogleFile(
    payload: SyncGoogleFileJobPayload,
  ): Promise<EnqueueSyncGoogleFileResult>;
}
