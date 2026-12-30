import { Hono, type MiddlewareHandler } from 'hono';
import { AppException } from '../../exceptions/app-exception.js';
import { requireAuth, requireAuthStrict, type AuthVariables } from '../../middleware/auth.js';
import { createAutocompleteRateLimiter } from '../chat/chat-autocomplete.service.js';
import {
  handleCreateTelegramLinkUrl,
  handleDisconnectTelegram,
  handleGetTelegramStatus,
  handleTelegramWebhook,
  handleUpdateTelegramSettings,
} from './telegram.controller.js';

const telegramMutationLimiter = createAutocompleteRateLimiter(15, 60_000, 2_000);
const rateLimitByUser: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
  const user = c.get('user');
  if (!telegramMutationLimiter.check(`${user.id}:${c.req.path}`)) {
    throw new AppException(429, 'Terlalu banyak permintaan Telegram. Coba lagi sebentar.');
  }
  await next();
};

export const telegramRoute = new Hono<{ Variables: AuthVariables }>();

telegramRoute.post('/webhook', handleTelegramWebhook);
telegramRoute.get('/', requireAuth, handleGetTelegramStatus);
telegramRoute.post('/link-url', requireAuthStrict, rateLimitByUser, handleCreateTelegramLinkUrl);
telegramRoute.patch('/settings', requireAuthStrict, rateLimitByUser, handleUpdateTelegramSettings);
telegramRoute.delete('/', requireAuthStrict, rateLimitByUser, handleDisconnectTelegram);
