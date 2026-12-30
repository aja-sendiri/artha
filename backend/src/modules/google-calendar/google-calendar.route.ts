import { Hono, type MiddlewareHandler } from 'hono';
import { AppException } from '../../exceptions/app-exception.js';
import { requireAuth, requireAuthStrict, type AuthVariables } from '../../middleware/auth.js';
import { createAutocompleteRateLimiter } from '../chat/chat-autocomplete.service.js';
import {
  handleConnectGoogleCalendar,
  handleCreateGoogleCalendarAuthUrl,
  handleDisconnectGoogleCalendar,
  handleGetGoogleCalendarStatus,
  handleListGoogleCalendarEvents,
  handleListGoogleCalendars,
  handleUpdateGoogleCalendarSettings,
} from './google-calendar.controller.js';

const calendarMutationLimiter = createAutocompleteRateLimiter(20, 60_000, 2_000);
const rateLimitByUser: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
  const user = c.get('user');
  if (!calendarMutationLimiter.check(`${user.id}:${c.req.path}`)) {
    throw new AppException(429, 'Terlalu banyak permintaan Google Calendar. Coba lagi sebentar.');
  }
  await next();
};

export const googleCalendarRoute = new Hono<{ Variables: AuthVariables }>();

googleCalendarRoute.get('/', requireAuth, handleGetGoogleCalendarStatus);
googleCalendarRoute.post('/auth-url', requireAuthStrict, rateLimitByUser, handleCreateGoogleCalendarAuthUrl);
googleCalendarRoute.post('/connect', requireAuthStrict, rateLimitByUser, handleConnectGoogleCalendar);
googleCalendarRoute.delete('/', requireAuthStrict, rateLimitByUser, handleDisconnectGoogleCalendar);
googleCalendarRoute.patch('/settings', requireAuthStrict, rateLimitByUser, handleUpdateGoogleCalendarSettings);
googleCalendarRoute.get('/calendars', requireAuth, handleListGoogleCalendars);
googleCalendarRoute.get('/events', requireAuth, handleListGoogleCalendarEvents);
