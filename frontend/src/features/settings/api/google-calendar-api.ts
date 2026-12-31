import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';

export const googleCalendarStatusSchema = z.object({
  configured: z.boolean(),
  connected: z.boolean(),
  email: z.string().nullable(),
  target_workspace_id: z.string().nullable(),
  default_calendar_id: z.string(),
  needs_reconnect: z.boolean(),
  last_error: z.string().nullable(),
});

export type GoogleCalendarStatus = z.infer<typeof googleCalendarStatusSchema>;

export const googleCalendarListItemSchema = z.object({
  id: z.string().min(1),
  summary: z.string(),
  description: z.string().nullable(),
  time_zone: z.string(),
  primary: z.boolean(),
  access_role: z.string(),
});

export type GoogleCalendarListItem = z.infer<typeof googleCalendarListItemSchema>;

const authUrlSchema = z.object({
  url: z.string().refine((value) => {
    try {
      return new URL(value).origin === 'https://accounts.google.com';
    } catch {
      return false;
    }
  }),
});

function isGoogleCalendarStatus(value: unknown): value is GoogleCalendarStatus {
  return googleCalendarStatusSchema.safeParse(value).success;
}

function isGoogleCalendarList(value: unknown): value is readonly GoogleCalendarListItem[] {
  return z.array(googleCalendarListItemSchema).safeParse(value).success;
}

export function isGoogleCalendarAuthUrlResponse(
  value: unknown,
): value is { readonly url: string } {
  return authUrlSchema.safeParse(value).success;
}

export async function getGoogleCalendarStatus(
  signal?: AbortSignal,
): Promise<GoogleCalendarStatus> {
  return apiRequest('/api/google-calendar', isGoogleCalendarStatus, {
    skipWorkspaceHeader: true,
    signal,
  });
}

export async function createGoogleCalendarAuthUrl(): Promise<string> {
  const data = await apiRequest(
    '/api/google-calendar/auth-url',
    isGoogleCalendarAuthUrlResponse,
    {
      method: 'POST',
      skipWorkspaceHeader: true,
    },
  );
  return data.url;
}

export async function connectGoogleCalendar(
  code: string,
  state: string,
): Promise<GoogleCalendarStatus> {
  return apiRequest('/api/google-calendar/connect', isGoogleCalendarStatus, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, state }),
    skipWorkspaceHeader: true,
  });
}

export async function disconnectGoogleCalendar(): Promise<GoogleCalendarStatus> {
  return apiRequest('/api/google-calendar', isGoogleCalendarStatus, {
    method: 'DELETE',
    skipWorkspaceHeader: true,
  });
}

export async function updateGoogleCalendarSettings(input: {
  readonly default_calendar_id?: string;
  readonly target_workspace_id?: string | null;
}): Promise<GoogleCalendarStatus> {
  return apiRequest('/api/google-calendar/settings', isGoogleCalendarStatus, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    skipWorkspaceHeader: true,
  });
}

export async function listGoogleCalendars(
  signal?: AbortSignal,
): Promise<readonly GoogleCalendarListItem[]> {
  return apiRequest('/api/google-calendar/calendars', isGoogleCalendarList, {
    skipWorkspaceHeader: true,
    signal,
  });
}
