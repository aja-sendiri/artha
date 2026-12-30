import { describe, expect, test } from 'bun:test';
import {
  CALENDAR_EVENTS_OWNED_SCOPE,
  CALENDAR_LIST_READONLY_SCOPE,
  buildGoogleCalendarAuthUrl,
  hasOnlyCalendarWorkspaceScopes,
  hasRequiredCalendarScopes,
} from '../../src/lib/google-oauth.js';
import { shouldRevokeGoogleProjectGrant } from '../../src/lib/google-revoke-guard.js';

describe('google-oauth calendar helpers', () => {
  test('builds isolated calendar auth URL with include_granted_scopes=false', () => {
    const rawUrl = buildGoogleCalendarAuthUrl('state-token');
    const url = new URL(rawUrl);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('include_granted_scopes')).toBe('false');
    expect(url.searchParams.get('access_type')).toBe('offline');
    const scopes = (url.searchParams.get('scope') ?? '').split(' ');
    expect(scopes).toContain(CALENDAR_EVENTS_OWNED_SCOPE);
    expect(scopes).toContain(CALENDAR_LIST_READONLY_SCOPE);
    expect(scopes.some((scope) => scope.includes('gmail') || scope.includes('drive'))).toBe(false);
  });

  test('validates required and isolated calendar scopes strictly', () => {
    const valid = [
      'openid',
      'email',
      CALENDAR_EVENTS_OWNED_SCOPE,
      CALENDAR_LIST_READONLY_SCOPE,
    ];
    expect(hasRequiredCalendarScopes(valid)).toBe(true);
    expect(hasOnlyCalendarWorkspaceScopes(valid)).toBe(true);
    expect(hasOnlyCalendarWorkspaceScopes([...valid, 'https://www.googleapis.com/auth/gmail.send'])).toBe(false);
    expect(hasRequiredCalendarScopes([CALENDAR_EVENTS_OWNED_SCOPE])).toBe(false);
  });
});

describe('shouldRevokeGoogleProjectGrant', () => {
  test('skips global revoke when any sibling Google connector remains active', async () => {
    const result = await shouldRevokeGoogleProjectGrant('user-1', 'gmail', {
      gmail: async () => true,
      google_workspace: async () => true,
      google_calendar: async () => false,
    });
    expect(result).toBe(false);
  });

  test('allows global revoke when disconnecting the last active Google connector', async () => {
    const result = await shouldRevokeGoogleProjectGrant('user-1', 'gmail', {
      gmail: async () => false,
      google_workspace: async () => false,
      google_calendar: async () => false,
    });
    expect(result).toBe(true);
  });

  test('fails safe (skips global revoke) if a sibling table check throws', async () => {
    const result = await shouldRevokeGoogleProjectGrant('user-1', 'google_workspace', {
      gmail: async () => {
        throw new Error('relation does not exist');
      },
      google_workspace: async () => false,
      google_calendar: async () => false,
    });
    expect(result).toBe(false);
  });
});
