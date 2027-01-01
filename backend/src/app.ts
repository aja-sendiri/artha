import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { AppException } from './exceptions/app-exception.js';
import { errorResponse } from './helpers/response.js';
import { corsMiddleware } from './middleware/cors.js';
import { errorHandler } from './middleware/error-handler.js';
import { apiRoutes } from './routes/index.js';

const DEFAULT_JSON_BODY_LIMIT_BYTES = 1024 * 1024;
const defaultBodyLimit = bodyLimit({
  maxSize: DEFAULT_JSON_BODY_LIMIT_BYTES,
  onError: () => {
    throw new AppException(413, 'Ukuran permintaan melebihi batas maksimal 1 MB.');
  },
});

export const app = new Hono();

app.use(
  '*',
  secureHeaders({
    crossOriginResourcePolicy: 'cross-origin',
    contentSecurityPolicy: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  }),
);
app.use('/api/*', corsMiddleware);
app.use('/api/*', async (c, next) => {
  await next();
  if (!c.res.headers.has('Cache-Control')) {
    c.header('Cache-Control', 'private, no-store');
  }
});
app.use('/api/*', async (c, next) => {
  if (
    c.req.path === '/api/contexts/upload' ||
    c.req.path === '/api/dashboard/layout' ||
    c.req.path === '/api/bug-reports'
  ) {
    await next();
    return;
  }
  await defaultBodyLimit(c, next);
});
app.onError(errorHandler);
app.notFound((c) => errorResponse(c, 'Route not found', 404));

app.route('/api', apiRoutes);
