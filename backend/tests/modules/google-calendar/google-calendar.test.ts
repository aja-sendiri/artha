import { describe, expect, test } from 'bun:test';
import { AppException } from '../../../src/exceptions/app-exception.js';
import { encryptSecret } from '../../../src/lib/crypto.js';
import { consumeOAuthStateNonce } from '../../../src/lib/oauth-state-nonce.js';
import {
  CALENDAR_EVENTS_OWNED_SCOPE,
  CALENDAR_LIST_READONLY_SCOPE,
} from '../../../src/lib/google-oauth.js';
import type {
  GoogleCalendarConnectionDto,
  GoogleCalendarConnectionRepository,
  GoogleCalendarOAuthClient,
} from '../../../src/modules/google-calendar/google-calendar.dto.js';
import {
  connectGoogleCalendar,
  createGoogleCalendarState,
  disconnectGoogleCalendar,
  listUserGoogleCalendarEvents,
} from '../../../src/modules/google-calendar/google-calendar.service.js';
import { toGoogleCalendarStatusResource } from '../../../src/modules/google-calendar/google-calendar.resource.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const WS_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

function ensureTestEnv(): void {
  process.env.GOOGLE_CLIENT_ID = 'test-client-id';
  process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
  process.env.APP_ENCRYPTION_KEY = TEST_KEY;
}

describe('google-calendar service', () => {
  test('connects, strips refresh_token_encrypted in resource, and respects revoke guard', async () => {
    ensureTestEnv();
    const { env } = await import('../../../src/config/env.js');
    Object.assign(env, {
      googleClientId: 'test-client-id',
      googleClientSecret: 'test-client-secret',
      appEncryptionKey: TEST_KEY,
    });

    let stored: GoogleCalendarConnectionDto | null = null;
    const events: string[] = [];
    const revoked: string[] = [];

    const repo: GoogleCalendarConnectionRepository = {
      find: async () => stored,
      save: async (_u, conn) => {
        stored = conn;
      },
      updateSettings: async (_u, settings) => {
        if (stored === null) return null;
        stored = { ...stored, ...settings };
        return stored;
      },
      markReconnect: async (_u, msg) => {
        if (stored !== null) stored = { ...stored, needs_reconnect: true, last_error: msg };
      },
      remove: async () => {
        stored = null;
      },
    };
    const oauth: GoogleCalendarOAuthClient = {
      exchangeCode: async () => ({
        email: 'toko@example.com',
        refreshToken: 'refresh-123',
        grantedScopes: ['openid', 'email', CALENDAR_EVENTS_OWNED_SCOPE, CALENDAR_LIST_READONLY_SCOPE],
      }),
      refreshAccessToken: async () => 'access-123',
      revokeToken: async (token) => {
        revoked.push(token);
      },
    };
    const audit = {
      recordAuditLog: async (entry: { event: string }) => {
        events.push(entry.event);
      },
    };

    const state = createGoogleCalendarState(USER_ID);
    const consumeMemNonce = async (nonce: string, expiresAt: number) =>
      consumeOAuthStateNonce(nonce, expiresAt);
    const connected = await connectGoogleCalendar(
      USER_ID,
      { code: 'auth-code', state },
      repo,
      oauth,
      audit,
      async () => WS_ID,
      consumeMemNonce,
    );
    const resource = toGoogleCalendarStatusResource(connected);
    expect(resource.connected).toBe(true);
    expect(resource.email).toBe('toko@example.com');
    expect('refresh_token_encrypted' in resource).toBe(false);
    expect(events).toEqual(['google_calendar_connected']);

    await expect(
      connectGoogleCalendar(
        USER_ID,
        { code: 'auth-code', state },
        repo,
        oauth,
        audit,
        async () => WS_ID,
        consumeMemNonce,
      ),
    ).rejects.toBeInstanceOf(AppException);

    await disconnectGoogleCalendar(USER_ID, repo, oauth, audit, async () => WS_ID, async () => false);
    expect(stored).toBeNull();
    expect(revoked).toEqual([]);

    stored = {
      email: 'toko@example.com',
      refresh_token_encrypted: encryptSecret('refresh-456'),
      granted_scopes: [CALENDAR_EVENTS_OWNED_SCOPE, CALENDAR_LIST_READONLY_SCOPE],
      target_workspace_id: WS_ID,
      default_calendar_id: 'primary',
      needs_reconnect: false,
      last_error: null,
    };
    const listed = await listUserGoogleCalendarEvents(USER_ID, {}, repo, oauth, {
      listCalendars: async () => [],
      listEvents: async (_tok, opts) => {
        expect(opts?.calendarId).toBe('primary');
        return [];
      },
    });
    expect(listed).toEqual([]);

    await disconnectGoogleCalendar(USER_ID, repo, oauth, audit, async () => WS_ID, async () => true);
    expect(revoked).toEqual(['refresh-456']);

    const mixedState = createGoogleCalendarState(USER_ID);
    await expect(
      connectGoogleCalendar(
        USER_ID,
        { code: 'mixed-code', state: mixedState },
        repo,
        {
          ...oauth,
          exchangeCode: async () => ({
            email: 'toko@example.com',
            refreshToken: 'refresh-mixed',
            grantedScopes: ['openid', 'email', CALENDAR_EVENTS_OWNED_SCOPE],
          }),
        },
        audit,
        async () => WS_ID,
        consumeMemNonce,
      ),
    ).rejects.toBeInstanceOf(AppException);
  });
});
