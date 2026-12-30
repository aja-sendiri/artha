import type {
  CalendarEventItem,
  CalendarListItem,
  ListCalendarEventsOptions,
} from '../../lib/google-calendar-api.js';
import type { GoogleGrant } from '../../lib/google-oauth.js';

export interface GoogleCalendarConnectionDto {
  readonly email: string;
  readonly refresh_token_encrypted: string;
  readonly granted_scopes: readonly string[];
  readonly target_workspace_id: string | null;
  readonly default_calendar_id: string;
  readonly needs_reconnect: boolean;
  readonly last_error: string | null;
}

export interface ConnectGoogleCalendarDto {
  readonly code: string;
  readonly state: string;
}

export interface UpdateGoogleCalendarSettingsDto {
  readonly target_workspace_id?: string | null | undefined;
  readonly default_calendar_id?: string | undefined;
}

export interface GoogleCalendarConnectionRepository {
  find(userId: string): Promise<GoogleCalendarConnectionDto | null>;
  save(userId: string, connection: GoogleCalendarConnectionDto): Promise<void>;
  updateSettings(
    userId: string,
    settings: UpdateGoogleCalendarSettingsDto,
  ): Promise<GoogleCalendarConnectionDto | null>;
  markReconnect(userId: string, message: string): Promise<void>;
  remove(userId: string): Promise<void>;
}

export interface GoogleCalendarOAuthClient {
  exchangeCode(code: string): Promise<GoogleGrant | null>;
  refreshAccessToken(refreshToken: string): Promise<string>;
  revokeToken(refreshToken: string): Promise<void>;
}

export interface GoogleCalendarReadClient {
  listCalendars(accessToken: string): Promise<CalendarListItem[]>;
  listEvents(accessToken: string, options?: ListCalendarEventsOptions): Promise<CalendarEventItem[]>;
}
