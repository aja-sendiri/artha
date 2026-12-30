import { isGoogleConfigured } from '../../lib/google-oauth.js';
import type { GoogleCalendarConnectionDto } from './google-calendar.dto.js';

export interface GoogleCalendarStatusResource {
  readonly configured: boolean;
  readonly connected: boolean;
  readonly email: string | null;
  readonly target_workspace_id: string | null;
  readonly default_calendar_id: string;
  readonly needs_reconnect: boolean;
  readonly last_error: string | null;
}

export function toGoogleCalendarStatusResource(
  connection: GoogleCalendarConnectionDto | null,
): GoogleCalendarStatusResource {
  return {
    configured: isGoogleConfigured(),
    connected: connection !== null,
    email: connection?.email ?? null,
    target_workspace_id: connection?.target_workspace_id ?? null,
    default_calendar_id: connection?.default_calendar_id ?? 'primary',
    needs_reconnect: connection?.needs_reconnect ?? false,
    last_error: connection?.last_error ?? null,
  };
}
