import type { Context } from 'hono';
import { successResponse } from '../../helpers/response.js';
import type { AuthVariables } from '../../middleware/auth.js';
import {
  parseConnectCalendarBody,
  parseListCalendarEventsQuery,
  parseUpdateCalendarSettingsBody,
} from './google-calendar.request.js';
import { toGoogleCalendarStatusResource } from './google-calendar.resource.js';
import {
  connectGoogleCalendar,
  createGoogleCalendarAuthUrl,
  disconnectGoogleCalendar,
  getGoogleCalendarConnection,
  listUserGoogleCalendarEvents,
  listUserGoogleCalendars,
  updateGoogleCalendarSettings,
} from './google-calendar.service.js';

type AppContext = Context<{ Variables: AuthVariables }>;

export async function handleGetGoogleCalendarStatus(c: AppContext) {
  const connection = await getGoogleCalendarConnection(c.get('user').id);
  return successResponse(
    c,
    toGoogleCalendarStatusResource(connection),
    'Status Google Calendar berhasil dimuat.',
  );
}

export async function handleCreateGoogleCalendarAuthUrl(c: AppContext) {
  const url = createGoogleCalendarAuthUrl(c.get('user').id);
  return successResponse(c, { url }, 'Tautan koneksi Google Calendar berhasil dibuat.');
}

export async function handleConnectGoogleCalendar(c: AppContext) {
  const body = await parseConnectCalendarBody(c);
  const connection = await connectGoogleCalendar(c.get('user').id, body);
  return successResponse(
    c,
    toGoogleCalendarStatusResource(connection),
    'Google Calendar berhasil dihubungkan.',
  );
}

export async function handleDisconnectGoogleCalendar(c: AppContext) {
  await disconnectGoogleCalendar(c.get('user').id);
  return successResponse(c, toGoogleCalendarStatusResource(null), 'Google Calendar diputuskan.');
}

export async function handleUpdateGoogleCalendarSettings(c: AppContext) {
  const body = await parseUpdateCalendarSettingsBody(c);
  const connection = await updateGoogleCalendarSettings(c.get('user').id, body);
  return successResponse(
    c,
    toGoogleCalendarStatusResource(connection),
    'Pengaturan Google Calendar berhasil diperbarui.',
  );
}

export async function handleListGoogleCalendars(c: AppContext) {
  const items = await listUserGoogleCalendars(c.get('user').id);
  return successResponse(c, items, 'Daftar kalender berhasil dimuat.');
}

export async function handleListGoogleCalendarEvents(c: AppContext) {
  const query = parseListCalendarEventsQuery(c);
  const items = await listUserGoogleCalendarEvents(c.get('user').id, {
    calendarId: query.calendar_id,
    timeMin: query.time_min,
    timeMax: query.time_max,
    query: query.q,
    maxResults: query.max_results,
  });
  return successResponse(c, items, 'Daftar jadwal berhasil dimuat.');
}
