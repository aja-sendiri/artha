import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { decryptSecret, encryptSecret } from '../../src/lib/crypto.js';
import { consumeOAuthStateNonce } from '../../src/lib/oauth-state-nonce.js';
import {
  exchangeGoogleCode,
  GMAIL_READONLY_SCOPE,
  GMAIL_SEND_SCOPE,
  GmailReconnectError,
} from '../../src/lib/google-oauth.js';
import { sendEmail } from '../../src/lib/mailer.js';
import { requireAuthStrict, type AuthVariables } from '../../src/middleware/auth.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import type { AuthRepository } from '../../src/modules/auth/auth.dto.js';
import type {
  GmailConnectionDto,
  GmailRepository,
  GoogleClient,
} from '../../src/modules/gmail/gmail.dto.js';
import { toGmailStatusResource } from '../../src/modules/gmail/gmail.resource.js';
import { gmailRateLimitByUser, gmailRoute } from '../../src/modules/gmail/gmail.route.js';
import {
  connectGmail,
  createGmailAuthUrl,
  createGmailState,
  disconnectGmail,
} from '../../src/modules/gmail/gmail.service.js';

const USER_ID = '00000000-0000-4000-8000-00000000000a';
const OTHER_USER_ID = '00000000-0000-4000-8000-00000000000b';
const originalEnv = { ...env };
const originalFetch = globalThis.fetch;

beforeEach(() => {
  Object.assign(env, {
    googleClientId: 'client-id',
    googleClientSecret: 'client-secret',
    appEncryptionKey: 'ab'.repeat(32),
    frontendUrl: 'http://localhost:5173',
  });
});

afterEach(() => {
  Object.assign(env, originalEnv);
  globalThis.fetch = originalFetch;
});

function setup(
  options: { grant?: null; grantedScopes?: readonly string[]; revokeError?: Error } = {},
) {
  const rows = new Map<string, GmailConnectionDto>();
  const revoked: string[] = [];
  const events: string[] = [];
  const repo: GmailRepository = {
    find: async (userId) => rows.get(userId) ?? null,
    async save(userId, connection) {
      rows.set(userId, connection);
    },
    async updateSettings(userId, settings) {
      const existing = rows.get(userId);
      if (existing === undefined) return null;
      const updated: GmailConnectionDto = {
        ...existing,
        attachment_workspace_id:
          settings.attachment_workspace_id !== undefined
            ? settings.attachment_workspace_id
            : existing.attachment_workspace_id,
        sync_enabled:
          settings.sync_enabled !== undefined ? settings.sync_enabled : existing.sync_enabled,
      };
      rows.set(userId, updated);
      return updated;
    },
    async remove(userId) {
      rows.delete(userId);
    },
  };
  const google: GoogleClient = {
    exchangeCode: async () =>
      options.grant === null
        ? null
        : {
            email: 'toko@example.com',
            refreshToken: 'refresh-1',
            grantedScopes: options.grantedScopes ?? [GMAIL_SEND_SCOPE, GMAIL_READONLY_SCOPE],
          },
    async revokeToken(token) {
      if (options.revokeError !== undefined) throw options.revokeError;
      revoked.push(token);
    },
  };
  const audit: Pick<AuthRepository, 'recordAuditLog'> = {
    async recordAuditLog(entry) {
      events.push(entry.event);
    },
  };
  return { rows, revoked, events, repo, google, audit };
}

function stubFetch(responses: readonly Response[]) {
  const queue = [...responses];
  const requests: { url: string; body: string }[] = [];
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      requests.push({ url: String(input), body: String(init?.body) });
      const next = queue.shift();
      if (next === undefined) throw new Error('Unexpected fetch call');
      return next;
    },
    { preconnect: originalFetch.preconnect },
  );
  return requests;
}

function idToken(claims: Record<string, unknown>): string {
  return `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;
}

describe('gmail connection', () => {
  test('builds a Google URL requesting send and readonly scopes', () => {
    const url = new URL(createGmailAuthUrl(USER_ID));
    expect(url.host).toBe('accounts.google.com');
    expect(url.searchParams.get('scope')).toBe(
      `openid email ${GMAIL_SEND_SCOPE} ${GMAIL_READONLY_SCOPE}`,
    );
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:5173/settings/gmail');
  });

  test('stores the refresh token encrypted and never returns it', async () => {
    const { rows, events, repo, google, audit } = setup();
    const connection = await connectGmail(
      USER_ID,
      { code: 'code', state: createGmailState(USER_ID) },
      repo,
      google,
      audit,
      async (nonce, expiresAt) => consumeOAuthStateNonce(nonce, expiresAt),
    );
    expect(events).toEqual(['gmail_connected']);
    const stored = rows.get(USER_ID)?.refresh_token_encrypted ?? '';
    expect(stored).not.toContain('refresh-1');
    expect(decryptSecret(stored)).toBe('refresh-1');
    expect(toGmailStatusResource(connection, true)).toEqual({
      available: true,
      email: 'toko@example.com',
      can_read_inbox: true,
      needs_reconnect: false,
      granted_scopes: [GMAIL_SEND_SCOPE, GMAIL_READONLY_SCOPE],
      attachment_workspace_id: null,
      sync_enabled: false,
      last_synced_at: null,
      last_sync_error: null,
    });
  });

  test('marks legacy send-only connection as needs_reconnect and can_read_inbox false', async () => {
    const { repo, google, audit } = setup({ grantedScopes: [GMAIL_SEND_SCOPE] });
    const connection = await connectGmail(
      USER_ID,
      { code: 'code', state: createGmailState(USER_ID) },
      repo,
      google,
      audit,
      async (nonce, expiresAt) => consumeOAuthStateNonce(nonce, expiresAt),
    );
    expect(toGmailStatusResource(connection, true)).toMatchObject({
      email: 'toko@example.com',
      can_read_inbox: false,
      needs_reconnect: true,
    });
  });

  test('resets sync cursors when reconnecting with a different Google account', async () => {
    const { rows, repo, google, audit } = setup();
    rows.set(USER_ID, {
      email: 'akun-lama@example.com',
      refresh_token_encrypted: encryptSecret('old-token'),
      granted_scopes: [GMAIL_SEND_SCOPE, GMAIL_READONLY_SCOPE],
      attachment_workspace_id: USER_ID,
      sync_enabled: true,
      last_synced_at: '2026-12-24T12:00:00.000Z',
      last_history_id: '999',
      last_sync_error: 'old error',
      needs_reconnect: true,
    });
    const reconnected = await connectGmail(
      USER_ID,
      { code: 'code', state: createGmailState(USER_ID) },
      repo,
      google,
      audit,
      async (nonce, expiresAt) => consumeOAuthStateNonce(nonce, expiresAt),
    );
    expect(reconnected.email).toBe('toko@example.com');
    expect(reconnected.last_synced_at).toBeNull();
    expect(reconnected.last_history_id).toBeNull();
    expect(reconnected.last_sync_error).toBeNull();
    expect(reconnected.needs_reconnect).toBe(false);
    expect(reconnected.attachment_workspace_id).toBe(USER_ID);
  });

  test('rejects forged, expired, other users, and wrong-purpose states', async () => {
    const { rows, repo, google, audit } = setup();
    const wrongPurposeState = encryptSecret(
      JSON.stringify({
        user_id: USER_ID,
        purpose: 'google_workspace',
        expires_at: Date.now() + 60_000,
        nonce: 'wrong-purpose-nonce',
      }),
    );
    for (const state of [
      'forged',
      createGmailState(OTHER_USER_ID),
      createGmailState(USER_ID, Date.now() - 1),
      wrongPurposeState,
    ]) {
      await expect(
        connectGmail(
          USER_ID,
          { code: 'code', state },
          repo,
          google,
          audit,
          async (nonce, expiresAt) => consumeOAuthStateNonce(nonce, expiresAt),
        ),
      ).rejects.toThrow('tidak valid atau kedaluwarsa');
    }
    expect(rows.size).toBe(0);
  });

  test('saves nothing when the send permission was not granted', async () => {
    const { rows, repo, google, audit } = setup({ grant: null });
    await expect(
      connectGmail(
        USER_ID,
        { code: 'code', state: createGmailState(USER_ID) },
        repo,
        google,
        audit,
        async (nonce, expiresAt) => consumeOAuthStateNonce(nonce, expiresAt),
      ),
    ).rejects.toThrow('izin mengirim serta membaca kotak masuk');
    expect(rows.size).toBe(0);
  });

  test('disconnects even when Google fails to revoke the token', async () => {
    for (const revokeError of [undefined, new Error('offline')]) {
      const { rows, revoked, events, repo, google, audit } = setup(
        revokeError === undefined ? {} : { revokeError },
      );
      rows.set(USER_ID, {
        email: 'toko@example.com',
        refresh_token_encrypted: encryptSecret('refresh-1'),
        granted_scopes: [GMAIL_SEND_SCOPE, GMAIL_READONLY_SCOPE],
        attachment_workspace_id: null,
        sync_enabled: false,
        last_synced_at: null,
        last_history_id: null,
        last_sync_error: null,
        needs_reconnect: false,
      });
      await disconnectGmail(USER_ID, repo, google, audit, async () => true);
      expect(rows.size).toBe(0);
      expect(events).toEqual(['gmail_disconnected']);
      expect(revoked).toEqual(revokeError === undefined ? ['refresh-1'] : []);
    }
  });

  test('requires a signed-in user for all gmail routes', async () => {
    for (const [method, path] of [
      ['GET', '/api/gmail'],
      ['POST', '/api/gmail/auth-url'],
      ['POST', '/api/gmail/connect'],
      ['DELETE', '/api/gmail'],
      ['PATCH', '/api/gmail/settings'],
      ['POST', '/api/gmail/sync'],
      ['GET', '/api/gmail/messages'],
      ['GET', `/api/gmail/messages/${USER_ID}`],
    ] as const) {
      expect((await app.request(path, { method })).status).toBe(401);
    }
  });

  test('attaches strict auth and per-user rate limiter to gmail mutation routes', async () => {
    const mutationRoutes = [
      ['POST', '/auth-url'],
      ['POST', '/connect'],
      ['DELETE', '/'],
      ['PATCH', '/settings'],
      ['POST', '/sync'],
    ] as const;

    for (const [method, path] of mutationRoutes) {
      const handlers = gmailRoute.routes
        .filter((route) => route.method === method && route.path === path)
        .map((route) => route.handler);
      expect(handlers).toContain(requireAuthStrict);
      expect(handlers).toContain(gmailRateLimitByUser);
    }

    const probe = new Hono<{ Variables: AuthVariables }>();
    probe.onError(errorHandler);
    probe.post(
      '/sync',
      async (c, next) => {
        c.set('user', {
          id: '00000000-0000-4000-8000-000000009999',
          email: null,
          role: 'authenticated',
        });
        await next();
      },
      gmailRateLimitByUser,
      (c) => c.json({ ok: true }),
    );

    for (let i = 0; i < 20; i += 1) {
      expect((await probe.request('/sync', { method: 'POST' })).status).toBe(200);
    }
    expect((await probe.request('/sync', { method: 'POST' })).status).toBe(429);
  });
});

describe('google client', () => {
  test('rejects a grant without send scope and returns granted scopes', async () => {
    const id_token = idToken({
      email: 'toko@example.com',
      email_verified: true,
      iss: 'https://accounts.google.com',
      aud: env.googleClientId !== '' ? env.googleClientId : 'test-client-id',
    });
    stubFetch([
      Response.json({ refresh_token: 'refresh-1', id_token, scope: 'openid email' }),
      Response.json({
        refresh_token: 'refresh-1',
        id_token,
        scope: `openid email ${GMAIL_SEND_SCOPE} ${GMAIL_READONLY_SCOPE}`,
      }),
    ]);
    expect(await exchangeGoogleCode('code')).toBeNull();
    expect(await exchangeGoogleCode('code')).toEqual({
      email: 'toko@example.com',
      refreshToken: 'refresh-1',
      grantedScopes: ['openid', 'email', GMAIL_SEND_SCOPE, GMAIL_READONLY_SCOPE],
    });
  });

  test('sends the message through the connected Gmail', async () => {
    const requests = stubFetch([
      Response.json({ access_token: 'access-1' }),
      Response.json({ id: 'gmail-message-1' }),
    ]);
    const id = await sendEmail({
      to: 'supplier@example.com',
      fromName: 'Toko Contoh',
      subject: 'Pesanan',
      text: 'Halo',
      html: '<p>Halo</p>',
      messageKey: 'job-1',
      gmail: { email: 'toko@example.com', refreshTokenEncrypted: encryptSecret('refresh-1') },
    });
    expect(id).toBe('gmail-message-1');
    const { raw } = JSON.parse(requests[1]?.body ?? '{}') as { raw: string };
    const message = Buffer.from(raw, 'base64url').toString('utf8');
    expect(message).toContain('From: Toko Contoh <toko@example.com>');
    expect(message).toContain('To: supplier@example.com');
  });

  test('reports a revoked connection as reconnect needed', async () => {
    stubFetch([Response.json({ error: 'invalid_grant' }, { status: 400 })]);
    await expect(
      sendEmail({
        to: 'supplier@example.com',
        fromName: 'Toko Contoh',
        subject: 'Pesanan',
        text: 'Halo',
        html: '<p>Halo</p>',
        messageKey: 'job-1',
        gmail: { email: 'toko@example.com', refreshTokenEncrypted: encryptSecret('refresh-1') },
      }),
    ).rejects.toBeInstanceOf(GmailReconnectError);
  });
});
