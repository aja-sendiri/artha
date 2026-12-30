import { describe, expect, it } from 'bun:test';
import {
  DRIVE_FILE_SCOPE,
  GMAIL_READONLY_SCOPE,
  GMAIL_SEND_SCOPE,
  buildGoogleAuthUrl,
  buildGoogleWorkspaceAuthUrl,
  hasOnlyDriveFileWorkspaceScope,
} from '../../src/lib/google-oauth.js';

describe('google-oauth workspace isolation', () => {
  it('builds Gmail auth URL with Gmail scopes and /settings/gmail redirect', () => {
    const url = new URL(buildGoogleAuthUrl('state-1'));
    expect(url.searchParams.get('redirect_uri')).toEndWith('/settings/gmail');
    expect(url.searchParams.get('scope')).toContain(GMAIL_SEND_SCOPE);
    expect(url.searchParams.get('scope')).toContain(GMAIL_READONLY_SCOPE);
  });

  it('builds Workspace auth URL with drive.file only and include_granted_scopes=false', () => {
    const url = new URL(buildGoogleWorkspaceAuthUrl('state-2'));
    expect(url.searchParams.get('redirect_uri')).toEndWith('/settings/integrations/google');
    expect(url.searchParams.get('include_granted_scopes')).toBe('false');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('scope')).toBe(`openid email ${DRIVE_FILE_SCOPE}`);
    expect(url.searchParams.get('scope')).not.toContain(GMAIL_SEND_SCOPE);
    expect(url.searchParams.get('scope')).not.toContain(GMAIL_READONLY_SCOPE);
  });

  it('accepts only drive.file plus identity scopes for Picker isolation', () => {
    expect(hasOnlyDriveFileWorkspaceScope(['openid', 'email', DRIVE_FILE_SCOPE])).toBe(true);
    expect(hasOnlyDriveFileWorkspaceScope(['openid', DRIVE_FILE_SCOPE])).toBe(true);
    expect(hasOnlyDriveFileWorkspaceScope([DRIVE_FILE_SCOPE, GMAIL_READONLY_SCOPE])).toBe(false);
    expect(hasOnlyDriveFileWorkspaceScope([DRIVE_FILE_SCOPE, GMAIL_SEND_SCOPE])).toBe(false);
    expect(hasOnlyDriveFileWorkspaceScope(['openid', 'email'])).toBe(false);
  });

  it('rejects malformed or mismatched-audience id_token cleanly without throwing', async () => {
    const { exchangeGoogleCodeWithOptions } = await import('../../src/lib/google-oauth.js');
    const originalFetch = globalThis.fetch;
    const makeJwt = (payload: Record<string, unknown>) =>
      `hdr.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`;

    try {
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            access_token: 'at',
            refresh_token: 'rt',
            scope: `openid email ${DRIVE_FILE_SCOPE}`,
            id_token: 'not-a-valid-jwt',
          }),
          { status: 200 },
        )) as typeof fetch;

      const malformedResult = await exchangeGoogleCodeWithOptions({
        code: 'c1',
        redirectUri: 'https://proto.tryartha.biz.id/settings/integrations/google',
        requiredScope: DRIVE_FILE_SCOPE,
      });
      expect(malformedResult).toBeNull();

      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            access_token: 'at',
            refresh_token: 'rt',
            scope: `openid email ${DRIVE_FILE_SCOPE}`,
            id_token: makeJwt({
              email: 'u@example.com',
              iss: 'https://evil.example.com',
              aud: 'wrong-client-id',
            }),
          }),
          { status: 200 },
        )) as typeof fetch;

      const mismatchResult = await exchangeGoogleCodeWithOptions({
        code: 'c2',
        redirectUri: 'https://proto.tryartha.biz.id/settings/integrations/google',
        requiredScope: DRIVE_FILE_SCOPE,
      });
      expect(mismatchResult).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
