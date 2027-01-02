import { Hono, type MiddlewareHandler } from 'hono';
import { AppException } from '../../exceptions/app-exception.js';
import { requireAuth, requireAuthStrict, type AuthVariables } from '../../middleware/auth.js';
import { createAutocompleteRateLimiter } from '../chat/chat-autocomplete.service.js';
import {
  handleConnectGmail,
  handleCreateGmailAuthUrl,
  handleDisconnectGmail,
  handleGetGmailMessageDetail,
  handleGetGmailStatus,
  handleListGmailMessages,
  handleTriggerGmailSync,
  handleUpdateGmailSettings,
} from './gmail.controller.js';

const gmailMutationLimiter = createAutocompleteRateLimiter(20, 60_000, 2_000);
export const gmailRateLimitByUser: MiddlewareHandler<{ Variables: AuthVariables }> = async (
  c,
  next,
) => {
  const user = c.get('user');
  if (!gmailMutationLimiter.check(`${user.id}:${c.req.path}`)) {
    throw new AppException(429, 'Terlalu banyak permintaan Gmail. Coba lagi sebentar.');
  }
  await next();
};

export const gmailRoute = new Hono<{ Variables: AuthVariables }>();

gmailRoute.get('/', requireAuth, handleGetGmailStatus);
gmailRoute.post('/auth-url', requireAuthStrict, gmailRateLimitByUser, handleCreateGmailAuthUrl);
gmailRoute.post('/connect', requireAuthStrict, gmailRateLimitByUser, handleConnectGmail);
gmailRoute.delete('/', requireAuthStrict, gmailRateLimitByUser, handleDisconnectGmail);
gmailRoute.patch('/settings', requireAuthStrict, gmailRateLimitByUser, handleUpdateGmailSettings);
gmailRoute.post('/sync', requireAuthStrict, gmailRateLimitByUser, handleTriggerGmailSync);
gmailRoute.get('/messages', requireAuth, handleListGmailMessages);
gmailRoute.get('/messages/:id', requireAuth, handleGetGmailMessageDetail);
