import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { AppException } from '../../exceptions/app-exception.js';
import {
  requireAuth,
  requireAuthStrict,
  type AuthVariables,
} from '../../middleware/auth.js';
import {
  createAutocompleteRateLimiter,
  type AutocompleteRateLimiter,
} from '../chat/chat-autocomplete.service.js';
import {
  handleCreateDemoSession,
  handleGetAuthConfig,
  handleGetMe,
  handleGetSession,
  handleLogout,
  handleUpdateMe,
} from './auth.controller.js';

const DEMO_RATE_LIMIT_MAX_PER_CLIENT = 15;
const DEMO_RATE_LIMIT_MAX_GLOBAL = 60;
const DEMO_RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_CLIENT_KEY_LENGTH = 100;

function resolveDemoClientKey(c: Context): string {
  const cfIp = c.req.header('cf-connecting-ip')?.trim();
  if (cfIp !== undefined && cfIp !== '') {
    return cfIp.slice(0, MAX_CLIENT_KEY_LENGTH);
  }

  const forwardedFor = c.req.header('x-forwarded-for');
  const firstHop = forwardedFor?.split(',')[0]?.trim();
  if (firstHop !== undefined && firstHop !== '') {
    return firstHop.slice(0, MAX_CLIENT_KEY_LENGTH);
  }

  return 'global-unknown';
}

export function createDemoRateLimitMiddleware(
  perClientLimiter: AutocompleteRateLimiter = createAutocompleteRateLimiter(
    DEMO_RATE_LIMIT_MAX_PER_CLIENT,
    DEMO_RATE_LIMIT_WINDOW_MS,
    2_000,
  ),
  globalLimiter: AutocompleteRateLimiter = createAutocompleteRateLimiter(
    DEMO_RATE_LIMIT_MAX_GLOBAL,
    DEMO_RATE_LIMIT_WINDOW_MS,
    10,
  ),
): MiddlewareHandler<{ Variables: AuthVariables }> {
  return async (c, next) => {
    const clientKey = resolveDemoClientKey(c);
    if (!perClientLimiter.check(clientKey) || !globalLimiter.check('global')) {
      throw new AppException(429, 'Terlalu banyak permintaan sesi demo. Coba lagi sebentar.');
    }
    await next();
  };
}

export const demoRateLimitMiddleware = createDemoRateLimitMiddleware();

export const authRoute = new Hono<{ Variables: AuthVariables }>();

authRoute.get('/config', handleGetAuthConfig);
authRoute.post('/demo', demoRateLimitMiddleware, handleCreateDemoSession);
authRoute.get('/session', requireAuth, handleGetSession);
authRoute.get('/me', requireAuth, handleGetMe);
authRoute.patch('/me', requireAuthStrict, handleUpdateMe);
authRoute.post('/logout', requireAuthStrict, handleLogout);
