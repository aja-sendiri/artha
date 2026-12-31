import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';

export const googleDriveSyncStatusSchema = z.enum([
  'synced',
  'pending',
  'access_revoked',
  'not_found',
  'error',
]);

export type GoogleDriveSyncStatus = z.infer<typeof googleDriveSyncStatusSchema>;

export const googleDriveFileSchema = z.object({
  id: z.string(),
  workspace_id: z.string(),
  context_file_id: z.string().nullable(),
  external_file_id: z.string(),
  file_name: z.string(),
  mime_type: z.string(),
  web_view_link: z.string().nullable(),
  remote_modified_at: z.string().nullable(),
  sync_status: googleDriveSyncStatusSchema,
  last_synced_at: z.string().nullable(),
  last_sync_error: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type GoogleDriveFileResource = z.infer<typeof googleDriveFileSchema>;

const googleDriveFileListSchema = z.array(googleDriveFileSchema);

const pickerTokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number(),
});

const syncResponseSchema = z.object({
  job_id: z.string(),
  status: z.enum(['queued', 'already_queued']),
});

function isGoogleDriveFileList(value: unknown): value is GoogleDriveFileResource[] {
  return googleDriveFileListSchema.safeParse(value).success;
}

function isPickerToken(
  value: unknown,
): value is { readonly access_token: string; readonly expires_in: number } {
  return pickerTokenSchema.safeParse(value).success;
}

function isSyncResponse(
  value: unknown,
): value is { readonly job_id: string; readonly status: 'queued' | 'already_queued' } {
  return syncResponseSchema.safeParse(value).success;
}

function isNullData(value: unknown): value is null {
  return value === null;
}

export interface LinkGoogleFilePayload {
  readonly external_file_id: string;
  readonly file_name?: string | undefined;
  readonly mime_type?: string | undefined;
  readonly web_view_link?: string | null | undefined;
}

export async function listGoogleDriveFiles(
  workspaceId: string,
  options?: { readonly signal?: AbortSignal | undefined },
): Promise<GoogleDriveFileResource[]> {
  return apiRequest(
    `/api/google-workspace/files?workspace_id=${encodeURIComponent(workspaceId)}`,
    isGoogleDriveFileList,
    { signal: options?.signal },
  );
}

export async function requestGooglePickerToken(): Promise<string> {
  const result = await apiRequest('/api/google-workspace/picker-token', isPickerToken, {
    method: 'POST',
    skipWorkspaceHeader: true,
  });
  return result.access_token;
}

export async function linkGoogleDriveFiles(
  workspaceId: string,
  files: readonly LinkGoogleFilePayload[],
): Promise<GoogleDriveFileResource[]> {
  return apiRequest('/api/google-workspace/files/link', isGoogleDriveFileList, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace_id: workspaceId, files }),
  });
}

export async function syncGoogleDriveFile(
  workspaceId: string,
  fileId: string,
): Promise<{ readonly job_id: string; readonly status: 'queued' | 'already_queued' }> {
  return apiRequest(
    `/api/google-workspace/files/${encodeURIComponent(fileId)}/sync?workspace_id=${encodeURIComponent(workspaceId)}`,
    isSyncResponse,
    { method: 'POST' },
  );
}

export async function unlinkGoogleDriveFile(workspaceId: string, fileId: string): Promise<void> {
  await apiRequest(
    `/api/google-workspace/files/${encodeURIComponent(fileId)}?workspace_id=${encodeURIComponent(workspaceId)}`,
    isNullData,
    { method: 'DELETE' },
  );
}
