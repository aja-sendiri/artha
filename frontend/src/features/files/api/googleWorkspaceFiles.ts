import { z } from 'zod';
import { env } from '@/config/env';
import {
  ApiError,
  WORKSPACE_HEADER_NAME,
  apiRequest,
} from '@/lib/api-client';
import { beginApiRequest, endApiRequest } from '@/lib/api-progress';
import { supabase } from '@/lib/supabase';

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

export function parseContentDispositionFileName(header: string | null): string | null {
  if (header === null || header.trim() === '') {
    return null;
  }
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8Match?.[1] !== undefined) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim()).trim();
      if (decoded !== '') {
        return decoded;
      }
    } catch {
      return null;
    }
  }
  const plainMatch = /filename="([^"]+)"/i.exec(header);
  if (plainMatch?.[1] !== undefined && plainMatch[1].trim() !== '') {
    return plainMatch[1].trim();
  }
  return null;
}

export async function downloadGoogleDriveFile(
  workspaceId: string,
  fileId: string,
  fallbackFileName: string,
): Promise<{ readonly blob: Blob; readonly fileName: string }> {
  const requestUrl = `${env.apiUrl}/api/google-workspace/files/${encodeURIComponent(fileId)}/download?workspace_id=${encodeURIComponent(workspaceId)}`;
  const headers = new Headers();
  headers.set(WORKSPACE_HEADER_NAME, workspaceId);

  beginApiRequest();
  try {
    if (supabase !== null) {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (typeof accessToken === 'string' && accessToken !== '') {
        headers.set('Authorization', `Bearer ${accessToken}`);
      }
    }

    const response = await fetch(requestUrl, { method: 'GET', headers });
    if (!response.ok) {
      let message = 'Gagal mengunduh file dari Google Drive.';
      try {
        const errorJson: unknown = await response.json();
        if (
          typeof errorJson === 'object' &&
          errorJson !== null &&
          'message' in errorJson &&
          typeof errorJson.message === 'string' &&
          errorJson.message.trim() !== ''
        ) {
          message = errorJson.message;
        }
      } catch {
        message = 'Gagal mengunduh file dari Google Drive.';
      }
      throw new ApiError(message, response.status, 'HTTP_ERROR');
    }

    const blob = await response.blob();
    const resolvedName =
      parseContentDispositionFileName(response.headers.get('Content-Disposition')) ??
      fallbackFileName;
    return { blob, fileName: resolvedName };
  } finally {
    endApiRequest();
  }
}
