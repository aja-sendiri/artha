import { z } from 'zod';
import { env } from '../config/env.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const CALENDAR_EVENTS_OWNED_SCOPE =
  'https://www.googleapis.com/auth/calendar.events.owned';
export const CALENDAR_LIST_READONLY_SCOPE =
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
const TIMEOUT_MS = 30_000;

const codeResponseSchema = z.object({
  refresh_token: z.string().min(1),
  scope: z.string(),
  id_token: z.string(),
});
const accessTokenSchema = z.object({ access_token: z.string().min(1) });
const idTokenClaimsSchema = z.object({
  email: z.email(),
  email_verified: z.literal(true),
  iss: z.enum(['https://accounts.google.com', 'accounts.google.com']),
  aud: z.string().min(1),
});
const oauthErrorSchema = z.object({ error: z.string() });
const sentMessageSchema = z.object({ id: z.string().min(1) });

export class GmailReconnectError extends Error {
  public constructor() {
    super('Koneksi Gmail terputus. Hubungkan ulang Gmail di halaman Pengaturan.');
    this.name = 'GmailReconnectError';
  }
}

export class GoogleWorkspaceReconnectError extends Error {
  public constructor() {
    super('Koneksi Google Workspace terputus. Hubungkan ulang di Pengaturan > Integrasi.');
    this.name = 'GoogleWorkspaceReconnectError';
  }
}

export class GoogleCalendarReconnectError extends Error {
  public constructor() {
    super('Koneksi Google Calendar terputus. Hubungkan ulang di Pengaturan > Integrasi.');
    this.name = 'GoogleCalendarReconnectError';
  }
}

export interface GoogleGrant {
  readonly email: string;
  readonly refreshToken: string;
  readonly grantedScopes: readonly string[];
}

export interface GoogleAuthUrlOptions {
  readonly state: string;
  readonly redirectUri: string;
  readonly scopes: readonly string[];
  readonly includeGrantedScopes?: boolean | undefined;
}

export interface ExchangeGoogleCodeOptions {
  readonly code: string;
  readonly redirectUri: string;
  readonly requiredScope: string;
}

export function hasGmailReadonlyScope(scopes: readonly string[]): boolean {
  return scopes.includes(GMAIL_READONLY_SCOPE);
}

export function hasDriveFileScope(scopes: readonly string[]): boolean {
  return scopes.includes(DRIVE_FILE_SCOPE);
}

export function hasOnlyDriveFileWorkspaceScope(scopes: readonly string[]): boolean {
  if (!scopes.includes(DRIVE_FILE_SCOPE)) {
    return false;
  }
  return scopes.every(
    (scope) =>
      scope === 'openid' ||
      scope === 'email' ||
      scope === 'https://www.googleapis.com/auth/userinfo.email' ||
      scope === DRIVE_FILE_SCOPE,
  );
}

export function hasRequiredCalendarScopes(scopes: readonly string[]): boolean {
  return (
    scopes.includes(CALENDAR_EVENTS_OWNED_SCOPE) &&
    scopes.includes(CALENDAR_LIST_READONLY_SCOPE)
  );
}

export function hasOnlyCalendarWorkspaceScopes(scopes: readonly string[]): boolean {
  if (!hasRequiredCalendarScopes(scopes)) {
    return false;
  }
  return scopes.every(
    (scope) =>
      scope === 'openid' ||
      scope === 'email' ||
      scope === 'https://www.googleapis.com/auth/userinfo.email' ||
      scope === CALENDAR_EVENTS_OWNED_SCOPE ||
      scope === CALENDAR_LIST_READONLY_SCOPE,
  );
}

export function isGoogleConfigured(): boolean {
  return env.googleClientId !== '' && env.googleClientSecret !== '' && env.appEncryptionKey !== '';
}

function redirectUri(): string {
  return new URL('/settings/gmail', env.frontendUrl).toString();
}

export function buildGoogleWorkspaceRedirectUri(): string {
  return new URL('/settings/integrations/google', env.frontendUrl).toString();
}

export function buildGoogleCalendarRedirectUri(): string {
  return new URL('/settings/integrations/google-calendar', env.frontendUrl).toString();
}

export function buildGoogleAuthUrlWithOptions(options: GoogleAuthUrlOptions): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  const params: Record<string, string> = {
    client_id: env.googleClientId,
    redirect_uri: options.redirectUri,
    response_type: 'code',
    scope: options.scopes.join(' '),
    access_type: 'offline',
    prompt: 'consent select_account',
    state: options.state,
  };
  if (options.includeGrantedScopes !== undefined) {
    params.include_granted_scopes = options.includeGrantedScopes ? 'true' : 'false';
  }
  url.search = new URLSearchParams(params).toString();
  return url.toString();
}

export function buildGoogleAuthUrl(state: string): string {
  return buildGoogleAuthUrlWithOptions({
    state,
    redirectUri: redirectUri(),
    scopes: ['openid', 'email', GMAIL_SEND_SCOPE, GMAIL_READONLY_SCOPE],
  });
}

export function buildGoogleWorkspaceAuthUrl(state: string): string {
  return buildGoogleAuthUrlWithOptions({
    state,
    redirectUri: buildGoogleWorkspaceRedirectUri(),
    scopes: ['openid', 'email', DRIVE_FILE_SCOPE],
    includeGrantedScopes: false,
  });
}

export function buildGoogleCalendarAuthUrl(state: string): string {
  return buildGoogleAuthUrlWithOptions({
    state,
    redirectUri: buildGoogleCalendarRedirectUri(),
    scopes: ['openid', 'email', CALENDAR_EVENTS_OWNED_SCOPE, CALENDAR_LIST_READONLY_SCOPE],
    includeGrantedScopes: false,
  });
}

async function postForm(url: string, form: Record<string, string>): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

export async function exchangeGoogleCodeWithOptions(
  options: ExchangeGoogleCodeOptions,
): Promise<GoogleGrant | null> {
  const response = await postForm(TOKEN_URL, {
    grant_type: 'authorization_code',
    code: options.code,
    client_id: env.googleClientId,
    client_secret: env.googleClientSecret,
    redirect_uri: options.redirectUri,
  });
  if (!response.ok) return null;

  const token = codeResponseSchema.safeParse(await response.json());
  if (!token.success) return null;
  const grantedScopes = Array.from(
    new Set(token.data.scope.split(/\s+/).filter((scope) => scope !== '')),
  );
  if (!grantedScopes.includes(options.requiredScope)) return null;

  const encodedClaims = token.data.id_token.split('.')[1];
  if (encodedClaims === undefined || encodedClaims === '') {
    return null;
  }
  let rawClaims: unknown;
  try {
    rawClaims = JSON.parse(Buffer.from(encodedClaims, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const parsedClaims = idTokenClaimsSchema.safeParse(rawClaims);
  if (!parsedClaims.success) {
    return null;
  }
  if (env.googleClientId !== '' && parsedClaims.data.aud !== env.googleClientId) {
    return null;
  }
  return {
    email: parsedClaims.data.email,
    refreshToken: token.data.refresh_token,
    grantedScopes,
  };
}

export async function exchangeGoogleCode(code: string): Promise<GoogleGrant | null> {
  return exchangeGoogleCodeWithOptions({
    code,
    redirectUri: redirectUri(),
    requiredScope: GMAIL_SEND_SCOPE,
  });
}

export async function exchangeGoogleWorkspaceCode(code: string): Promise<GoogleGrant | null> {
  const grant = await exchangeGoogleCodeWithOptions({
    code,
    redirectUri: buildGoogleWorkspaceRedirectUri(),
    requiredScope: DRIVE_FILE_SCOPE,
  });
  if (grant === null || !hasOnlyDriveFileWorkspaceScope(grant.grantedScopes)) {
    return null;
  }
  return grant;
}

export async function exchangeGoogleCalendarCode(code: string): Promise<GoogleGrant | null> {
  const grant = await exchangeGoogleCodeWithOptions({
    code,
    redirectUri: buildGoogleCalendarRedirectUri(),
    requiredScope: CALENDAR_EVENTS_OWNED_SCOPE,
  });
  if (grant === null || !hasOnlyCalendarWorkspaceScopes(grant.grantedScopes)) {
    return null;
  }
  return grant;
}

export async function revokeGoogleToken(refreshToken: string): Promise<void> {
  const response = await postForm(REVOKE_URL, { token: refreshToken });
  if (!response.ok) throw new Error(`Google token revoke failed with status ${response.status}.`);
}

export async function refreshAccessToken(refreshToken: string): Promise<string> {
  const response = await postForm(TOKEN_URL, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: env.googleClientId,
    client_secret: env.googleClientSecret,
  });
  const body: unknown = await response.json().catch(() => null);
  if (oauthErrorSchema.safeParse(body).data?.error === 'invalid_grant') {
    throw new GmailReconnectError();
  }
  if (!response.ok) throw new Error(`Google token refresh failed with status ${response.status}.`);
  return accessTokenSchema.parse(body).access_token;
}

export async function refreshWorkspaceAccessToken(refreshToken: string): Promise<string> {
  try {
    return await refreshAccessToken(refreshToken);
  } catch (error: unknown) {
    if (error instanceof GmailReconnectError) {
      throw new GoogleWorkspaceReconnectError();
    }
    throw error;
  }
}

export async function refreshCalendarAccessToken(refreshToken: string): Promise<string> {
  try {
    return await refreshAccessToken(refreshToken);
  } catch (error: unknown) {
    if (error instanceof GmailReconnectError) {
      throw new GoogleCalendarReconnectError();
    }
    throw error;
  }
}

export async function sendGmailApiMessage(refreshToken: string, message: Buffer): Promise<string> {
  const accessToken = await refreshAccessToken(refreshToken);
  const response = await fetch(SEND_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: message.toString('base64url') }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 401) throw new GmailReconnectError();
  if (!response.ok) throw new Error(`Gmail API send failed with status ${response.status}.`);
  return sentMessageSchema.parse(await response.json()).id;
}
