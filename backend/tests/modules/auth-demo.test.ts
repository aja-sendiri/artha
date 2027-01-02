import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { loadEnvConfig } from '../../src/config/env.js';
import { AppException } from '../../src/exceptions/app-exception.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { createAutocompleteRateLimiter } from '../../src/modules/chat/chat-autocomplete.service.js';
import type { DemoAuthProvider, DemoSessionDto } from '../../src/modules/auth/auth.dto.js';
import {
  toAuthConfigResource,
  toDemoSessionResource,
} from '../../src/modules/auth/auth.resource.js';
import { authRoute, createDemoRateLimitMiddleware } from '../../src/modules/auth/auth.route.js';
import { createDemoSession, getAuthConfig } from '../../src/modules/auth/auth.service.js';

function makeDemoSession(overrides: Partial<DemoSessionDto> = {}): DemoSessionDto {
  return {
    access_token: 'demo-access-token',
    refresh_token: 'demo-refresh-token',
    expires_in: 3600,
    expires_at: 1800000000,
    ...overrides,
  };
}

describe('auth demo no-login mode', () => {
  test('loadEnvConfig defaults NO_LOGIN_MODE to false and validates strictly', () => {
    const base = loadEnvConfig({});
    expect(base.noLoginMode).toBe(false);
    expect(base.demoUserEmail).toBe('');
    expect(base.demoUserPassword).toBe('');

    const explicitFalse = loadEnvConfig({ NO_LOGIN_MODE: 'false' });
    expect(explicitFalse.noLoginMode).toBe(false);

    expect(() => loadEnvConfig({ NO_LOGIN_MODE: 'yes' })).toThrow(
      'NO_LOGIN_MODE must be either "true" or "false".',
    );
    expect(() =>
      loadEnvConfig({
        NO_LOGIN_MODE: 'true',
        SUPABASE_ANON_KEY: 'anon',
        DEMO_USER_EMAIL: 'demo@example.com',
        DEMO_USER_PASSWORD: 'secret-password',
      }),
    ).toThrow('SUPABASE_URL must be set when NO_LOGIN_MODE is enabled.');
    expect(() =>
      loadEnvConfig({
        NO_LOGIN_MODE: 'true',
        SUPABASE_URL: 'https://example.supabase.co',
        DEMO_USER_EMAIL: 'demo@example.com',
        DEMO_USER_PASSWORD: 'secret-password',
      }),
    ).toThrow('SUPABASE_ANON_KEY must be set when NO_LOGIN_MODE is enabled.');
    expect(() =>
      loadEnvConfig({
        NO_LOGIN_MODE: 'true',
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_ANON_KEY: 'anon',
        DEMO_USER_EMAIL: 'not-an-email',
        DEMO_USER_PASSWORD: 'secret-password',
      }),
    ).toThrow('DEMO_USER_EMAIL must be a valid email when NO_LOGIN_MODE is enabled.');
    expect(() =>
      loadEnvConfig({
        NO_LOGIN_MODE: 'true',
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_ANON_KEY: 'anon',
        DEMO_USER_EMAIL: 'demo@example.com',
        DEMO_USER_PASSWORD: '   ',
      }),
    ).toThrow('DEMO_USER_PASSWORD must be set when NO_LOGIN_MODE is enabled.');

    const enabled = loadEnvConfig({
      NO_LOGIN_MODE: 'TRUE',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'anon-key',
      DEMO_USER_EMAIL: ' demo@example.com ',
      DEMO_USER_PASSWORD: 'secret-password',
    });
    expect(enabled.noLoginMode).toBe(true);
    expect(enabled.demoUserEmail).toBe('demo@example.com');
    expect(enabled.demoUserPassword).toBe('secret-password');
  });

  test('getAuthConfig and resource mappers expose only safe fields', () => {
    expect(getAuthConfig({ noLoginMode: false })).toEqual({ no_login_mode: false });
    expect(getAuthConfig({ noLoginMode: true })).toEqual({ no_login_mode: true });
    expect(toAuthConfigResource(true)).toEqual({ no_login_mode: true });

    const withExtra = {
      ...makeDemoSession(),
      demo_user_password: 'should-not-leak',
      internal_note: 'secret',
    };
    const resource = toDemoSessionResource(withExtra);
    expect(resource).toEqual({
      access_token: 'demo-access-token',
      refresh_token: 'demo-refresh-token',
      expires_in: 3600,
      expires_at: 1800000000,
    });
    expect('demo_user_password' in resource).toBe(false);
    expect('internal_note' in resource).toBe(false);
  });

  test('createDemoSession enforces flag, config, and delegates to provider', async () => {
    const calls: Array<{ readonly email: string; readonly password: string }> = [];
    const provider: DemoAuthProvider = {
      async signInWithPassword(email, password) {
        calls.push({ email, password });
        return makeDemoSession();
      },
    };

    await expect(
      createDemoSession(provider, {
        noLoginMode: false,
        demoUserEmail: 'demo@example.com',
        demoUserPassword: 'secret-password',
      }),
    ).rejects.toMatchObject({ statusCode: 404, message: 'Route not found' });
    expect(calls).toHaveLength(0);

    await expect(
      createDemoSession(provider, {
        noLoginMode: true,
        demoUserEmail: '',
        demoUserPassword: '',
      }),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(calls).toHaveLength(0);

    const session = await createDemoSession(provider, {
      noLoginMode: true,
      demoUserEmail: 'demo@example.com',
      demoUserPassword: 'secret-password',
    });
    expect(session).toEqual(makeDemoSession());
    expect(calls).toEqual([{ email: 'demo@example.com', password: 'secret-password' }]);
  });

  test('GET /config returns public flag and POST /demo returns 404 when disabled', async () => {
    const testApp = new Hono();
    testApp.onError(errorHandler);
    testApp.route('/api/auth', authRoute);

    const configRes = await testApp.request('/api/auth/config');
    expect(configRes.status).toBe(200);
    const configBody = await configRes.json();
    expect(configBody).toEqual({
      success: true,
      message: 'OK',
      data: { no_login_mode: false },
    });
    expect(JSON.stringify(configBody)).not.toContain('demoUserPassword');

    const demoRes = await testApp.request('/api/auth/demo', { method: 'POST' });
    expect(demoRes.status).toBe(404);
    const demoBody = await demoRes.json();
    expect(demoBody).toEqual({
      success: false,
      message: 'Route not found',
    });
  });

  test('demoRateLimitMiddleware enforces per-client and global limits with 429', async () => {
    const perClient = createAutocompleteRateLimiter(2, 60_000, 100);
    const global = createAutocompleteRateLimiter(3, 60_000, 10);
    const limitedApp = new Hono();
    limitedApp.onError(errorHandler);
    limitedApp.post('/demo', createDemoRateLimitMiddleware(perClient, global), (c) =>
      c.json({ ok: true }),
    );

    const first = await limitedApp.request('/demo', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1' },
    });
    const second = await limitedApp.request('/demo', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.10' },
    });
    const thirdSameClient = await limitedApp.request('/demo', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.10' },
    });
    const otherClientWithinGlobal = await limitedApp.request('/demo', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '198.51.100.20' },
    });
    const fourthGlobalExceeded = await limitedApp.request('/demo', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '198.51.100.21' },
    });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(thirdSameClient.status).toBe(429);
    expect(otherClientWithinGlobal.status).toBe(200);
    expect(fourthGlobalExceeded.status).toBe(429);
    expect(new AppException(429, 'limit').statusCode).toBe(429);
  });
});
