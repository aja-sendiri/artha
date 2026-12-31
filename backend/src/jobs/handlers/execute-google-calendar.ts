import { z } from 'zod';
import { decryptSecret } from '../../lib/crypto.js';
import {
  DEFAULT_CALENDAR_TIMEZONE,
  GoogleCalendarConflictError,
  buildDeterministicCalendarEventId,
  createCalendarEvent,
  updateCalendarEvent,
  validateCalendarEventTimes,
  type CalendarEventItem,
  type CreateCalendarEventInput,
  type UpdateCalendarEventInput,
} from '../../lib/google-calendar-api.js';
import {
  GoogleCalendarReconnectError,
  hasRequiredCalendarScopes,
  refreshCalendarAccessToken,
} from '../../lib/google-oauth.js';
import type { GoogleCalendarConnectionRepository } from '../../modules/google-calendar/google-calendar.dto.js';
import { supabaseGoogleCalendarConnectionRepository } from '../../modules/google-calendar/google-calendar.repository.js';
import type { ExecutableDraftRow } from './execute-approval.dto.js';

const baseEventPayloadSchema = z.object({
  calendar_id: z.string().trim().min(1).max(255).optional(),
  summary: z.string().trim().min(1).max(200),
  description: z.string().max(4000).nullable().optional(),
  location: z.string().max(500).nullable().optional(),
  start_date_time: z.string().trim().min(1).max(64).nullable().optional(),
  end_date_time: z.string().trim().min(1).max(64).nullable().optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  time_zone: z.string().trim().min(1).max(64).optional(),
});

const updateEventPayloadSchema = baseEventPayloadSchema.partial().extend({
  event_id: z.string().trim().min(5).max(1024),
});

export interface GoogleCalendarExecutorDeps {
  readonly connRepo?: GoogleCalendarConnectionRepository | undefined;
  readonly refreshAccessToken?: ((refreshToken: string) => Promise<string>) | undefined;
  readonly createEvent?: ((accessToken: string, input: CreateCalendarEventInput) => Promise<CalendarEventItem>) | undefined;
  readonly updateEvent?: ((accessToken: string, input: UpdateCalendarEventInput) => Promise<CalendarEventItem>) | undefined;
  readonly decryptToken?: ((encrypted: string) => string) | undefined;
}

export interface ExecuteGoogleCalendarResult {
  readonly eventId: string;
  readonly calendarId: string;
  readonly htmlLink: string | null;
}

export async function executeGoogleCalendarDraftAction(
  draft: ExecutableDraftRow,
  userId: string,
  _workspaceId: string,
  deps: GoogleCalendarExecutorDeps = {},
): Promise<ExecuteGoogleCalendarResult> {
  const connRepo = deps.connRepo ?? supabaseGoogleCalendarConnectionRepository;
  const connection = await connRepo.find(userId);
  if (connection === null) {
    throw new Error(
      'Google Calendar belum terhubung. Hubungkan terlebih dahulu di Pengaturan > Integrasi.',
    );
  }
  if (connection.needs_reconnect || !hasRequiredCalendarScopes(connection.granted_scopes)) {
    throw new Error(
      'Koneksi Google Calendar perlu dihubungkan ulang di Pengaturan > Integrasi.',
    );
  }

  const refreshFn = deps.refreshAccessToken ?? refreshCalendarAccessToken;
  const decryptFn = deps.decryptToken ?? decryptSecret;
  let accessToken: string;
  try {
    accessToken = await refreshFn(decryptFn(connection.refresh_token_encrypted));
  } catch (error: unknown) {
    if (error instanceof GoogleCalendarReconnectError) {
      await connRepo.markReconnect(userId, error.message);
      throw new Error(error.message);
    }
    throw new Error('Gagal memperbarui token Google Calendar.');
  }

  if (draft.action_type === 'google_calendar_event_create') {
    const parsed = baseEventPayloadSchema.safeParse(draft.payload);
    if (!parsed.success) {
      throw new Error('Data event Google Calendar tidak lengkap.');
    }
    const timeError = validateCalendarEventTimes(
      {
        startDateTime: parsed.data.start_date_time,
        endDateTime: parsed.data.end_date_time,
        startDate: parsed.data.start_date,
        endDate: parsed.data.end_date,
      },
      true,
    );
    if (timeError !== null) {
      throw new Error(`Data event Google Calendar tidak valid: ${timeError}`);
    }
    const data = parsed.data;
    const calendarId = data.calendar_id ?? connection.default_calendar_id;
    const deterministicEventId = buildDeterministicCalendarEventId(draft.id);
    const createFn = deps.createEvent ?? createCalendarEvent;
    try {
      const event = await createFn(accessToken, {
        calendarId,
        eventId: deterministicEventId,
        summary: data.summary,
        description: data.description,
        location: data.location,
        startDateTime: data.start_date_time,
        endDateTime: data.end_date_time,
        startDate: data.start_date,
        endDate: data.end_date,
        timeZone: data.time_zone ?? DEFAULT_CALENDAR_TIMEZONE,
      });
      return {
        eventId: event.id,
        calendarId,
        htmlLink: event.html_link,
      };
    } catch (error: unknown) {
      if (error instanceof GoogleCalendarReconnectError) {
        await connRepo.markReconnect(userId, error.message);
        throw new Error(error.message);
      }
      if (error instanceof GoogleCalendarConflictError) {
        return {
          eventId: deterministicEventId,
          calendarId,
          htmlLink: null,
        };
      }
      throw new Error('Gagal membuat event di Google Calendar.');
    }
  }

  if (draft.action_type === 'google_calendar_event_update') {
    const parsed = updateEventPayloadSchema.safeParse(draft.payload);
    if (!parsed.success) {
      throw new Error('Data pembaruan event Google Calendar tidak valid.');
    }
    const timeError = validateCalendarEventTimes(
      {
        startDateTime: parsed.data.start_date_time,
        endDateTime: parsed.data.end_date_time,
        startDate: parsed.data.start_date,
        endDate: parsed.data.end_date,
      },
      false,
    );
    if (timeError !== null) {
      throw new Error(`Data pembaruan event Google Calendar tidak valid: ${timeError}`);
    }
    const data = parsed.data;
    const calendarId = data.calendar_id ?? connection.default_calendar_id;
    const updateFn = deps.updateEvent ?? updateCalendarEvent;
    try {
      const event = await updateFn(accessToken, {
        calendarId,
        eventId: data.event_id,
        summary: data.summary,
        description: data.description,
        location: data.location,
        startDateTime: data.start_date_time,
        endDateTime: data.end_date_time,
        startDate: data.start_date,
        endDate: data.end_date,
        timeZone: data.time_zone ?? DEFAULT_CALENDAR_TIMEZONE,
      });
      return {
        eventId: event.id,
        calendarId,
        htmlLink: event.html_link,
      };
    } catch (error: unknown) {
      if (error instanceof GoogleCalendarReconnectError) {
        await connRepo.markReconnect(userId, error.message);
        throw new Error(error.message);
      }
      throw new Error('Gagal memperbarui event di Google Calendar.');
    }
  }

  throw new Error('Tipe aksi Google Calendar tidak dikenali.');
}
