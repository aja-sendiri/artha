import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';

export const googleWorkspaceStatusSchema = z.object({
  configured: z.boolean(),
  connected: z.boolean(),
  email: z.string().nullable(),
  target_workspace_id: z.string().nullable(),
  needs_reconnect: z.boolean(),
  last_error: z.string().nullable(),
});

export type GoogleWorkspaceStatus = z.infer<typeof googleWorkspaceStatusSchema>;

const authUrlSchema = z.object({
  url: z.string().refine((value) => {
    try {
      return new URL(value).origin === 'https://accounts.google.com';
    } catch {
      return false;
    }
  }),
});

function isGoogleWorkspaceStatus(value: unknown): value is GoogleWorkspaceStatus {
  return googleWorkspaceStatusSchema.safeParse(value).success;
}

export function isGoogleWorkspaceAuthUrlResponse(
  value: unknown,
): value is { readonly url: string } {
  return authUrlSchema.safeParse(value).success;
}

export async function getGoogleWorkspaceStatus(
  signal?: AbortSignal,
): Promise<GoogleWorkspaceStatus> {
  return apiRequest('/api/google-workspace', isGoogleWorkspaceStatus, {
    skipWorkspaceHeader: true,
    signal,
  });
}

export async function createGoogleWorkspaceAuthUrl(): Promise<string> {
  const data = await apiRequest(
    '/api/google-workspace/auth-url',
    isGoogleWorkspaceAuthUrlResponse,
    {
      method: 'POST',
      skipWorkspaceHeader: true,
    },
  );
  return data.url;
}

export async function connectGoogleWorkspace(
  code: string,
  state: string,
): Promise<GoogleWorkspaceStatus> {
  return apiRequest('/api/google-workspace/connect', isGoogleWorkspaceStatus, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, state }),
    skipWorkspaceHeader: true,
  });
}

export async function disconnectGoogleWorkspace(): Promise<GoogleWorkspaceStatus> {
  return apiRequest('/api/google-workspace', isGoogleWorkspaceStatus, {
    method: 'DELETE',
    skipWorkspaceHeader: true,
  });
}
