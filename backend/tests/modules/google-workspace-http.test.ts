import { describe, expect, it } from 'bun:test';
import { Hono } from 'hono';
import { AppException } from '../../src/exceptions/app-exception.js';
import { errorResponse } from '../../src/helpers/response.js';
import { googleWorkspaceRoute } from '../../src/modules/google-workspace/google-workspace.route.js';

function createTestApp() {
  const app = new Hono();
  app.onError((err, c) => {
    if (err instanceof AppException) {
      return errorResponse(c, err.message, err.statusCode);
    }
    return errorResponse(c, 'Internal server error', 500);
  });
  app.route('/api/google-workspace', googleWorkspaceRoute);
  return app;
}

describe('google-workspace HTTP routes', () => {
  it('rejects unauthenticated requests with 401 across all protected endpoints', async () => {
    const app = createTestApp();
    const checks: readonly [string, string][] = [
      ['GET', '/api/google-workspace'],
      ['POST', '/api/google-workspace/auth-url'],
      ['POST', '/api/google-workspace/connect'],
      ['DELETE', '/api/google-workspace'],
      ['PATCH', '/api/google-workspace/settings'],
      ['POST', '/api/google-workspace/picker-token'],
      ['GET', '/api/google-workspace/files'],
      ['POST', '/api/google-workspace/files/link'],
      ['POST', '/api/google-workspace/files/11111111-1111-4111-8111-111111111111/sync'],
      ['DELETE', '/api/google-workspace/files/11111111-1111-4111-8111-111111111111'],
    ];

    for (const [method, path] of checks) {
      const res = await app.request(path, { method });
      expect(res.status).toBe(401);
    }
  });
});
