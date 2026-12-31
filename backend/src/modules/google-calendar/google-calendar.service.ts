import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { decryptSecret, encryptSecret } from '../../lib/crypto.js';
import {
  listCalendarEvents,
  listCalendars,
  type CalendarEventItem,
  type CalendarListItem,
  type ListCalendarEventsOptions,
} from '../../lib/google-calendar-api.js';
import {
  GoogleCalendarReconnectError,
  buildGoogleCalendarAuthUrl,
  exchangeGoogleCalendarCode,
  hasOnlyCalendarWorkspaceScopes,
  isGoogleConfigured,
  refreshCalendarAccessToken,
  revokeGoogleToken,
} from '../../lib/google-oauth.js';
import {
  shouldRevokeGoogleProjectGrant,
  type GoogleRevokeGuard,
} from '../../lib/google-revoke-guard.js';
import {
  consumeOAuthStateNonceDurable,
  generateOAuthStateNonce,
  type OAuthStateNonceConsumer,
} from '../../lib/oauth-state-nonce.js';
import type { ApprovalsRepository, AuditLogInputDto } from '../approvals/approvals.dto.js';
import { supabaseApprovalsRepository } from '../approvals/approvals.repository.js';
import type { WorkspaceOwnershipChecker } from '../gmail/gmail.dto.js';
import { supabaseWorkspaceOwnershipChecker } from '../gmail/gmail.repository.js';
import { ensureDefaultWorkspace } from '../workspaces/workspaces.service.js';
import type {
  ConnectGoogleCalendarDto,
  GoogleCalendarConnectionDto,
  GoogleCalendarConnectionRepository,
  GoogleCalendarOAuthClient,
  GoogleCalendarReadClient,
  UpdateGoogleCalendarSettingsDto,
} from './google-calendar.dto.js';
import { supabaseGoogleCalendarConnectionRepository } from './google-calendar.repository.js';

type AuditRecorder = Pick<ApprovalsRepository, 'recordAuditLog'>;
type DefaultWorkspaceResolver = (userId: string) => Promise<string>;

const STATE_TTL_MS = 10 * 60 * 1000;
const stateSchema = z.object({
  user_id: z.string(),
  scope: z.literal('google_calendar'),
  expires_at: z.number(),
  nonce: z.string().min(1),
});

const defaultOAuthClient: GoogleCalendarOAuthClient = {
  exchangeCode: exchangeGoogleCalendarCode,
  refreshAccessToken: refreshCalendarAccessToken,
  revokeToken: revokeGoogleToken,
};

const defaultReadClient: GoogleCalendarReadClient = {
  listCalendars,
  listEvents: listCalendarEvents,
};

const defaultWorkspaceResolver: DefaultWorkspaceResolver = async (userId) =>
  (await ensureDefaultWorkspace(userId)).id;

async function recordAccountAuditLog(
  audit: AuditRecorder,
  resolveDefaultWorkspaceId: DefaultWorkspaceResolver,
  entry: Omit<AuditLogInputDto, 'workspace_id'>,
): Promise<void> {
  try {
    const workspaceId = await resolveDefaultWorkspaceId(entry.user_id);
    await audit.recordAuditLog({ ...entry, workspace_id: workspaceId });
  } catch (error: unknown) {
    console.error(
      'Failed to record Google Calendar audit log:',
      error instanceof Error ? error.message : error,
    );
  }
}

function assertConfigured(): void {
  if (!isGoogleConfigured()) {
    throw new AppException(503, 'Koneksi Google Calendar belum tersedia di server ini.');
  }
}

export function createGoogleCalendarState(
  userId: string,
  expiresAt = Date.now() + STATE_TTL_MS,
): string {
  return encryptSecret(
    JSON.stringify({
      user_id: userId,
      scope: 'google_calendar',
      expires_at: expiresAt,
      nonce: generateOAuthStateNonce(),
    }),
  );
}

async function isValidState(
  state: string,
  userId: string,
  consumeNonce: OAuthStateNonceConsumer,
): Promise<boolean> {
  try {
    const parsed = stateSchema.parse(JSON.parse(decryptSecret(state)));
    if (
      parsed.user_id !== userId ||
      parsed.scope !== 'google_calendar' ||
      parsed.expires_at <= Date.now()
    ) {
      return false;
    }
    return await consumeNonce(parsed.nonce, parsed.expires_at, 'google_calendar', userId);
  } catch {
    return false;
  }
}

export function createGoogleCalendarAuthUrl(userId: string): string {
  assertConfigured();
  return buildGoogleCalendarAuthUrl(createGoogleCalendarState(userId));
}

export async function getGoogleCalendarConnection(
  userId: string,
  repo: GoogleCalendarConnectionRepository = supabaseGoogleCalendarConnectionRepository,
): Promise<GoogleCalendarConnectionDto | null> {
  return repo.find(userId);
}

export async function connectGoogleCalendar(
  userId: string,
  input: ConnectGoogleCalendarDto,
  repo: GoogleCalendarConnectionRepository = supabaseGoogleCalendarConnectionRepository,
  oauth: GoogleCalendarOAuthClient = defaultOAuthClient,
  audit: AuditRecorder = supabaseApprovalsRepository,
  resolveDefaultWorkspaceId: DefaultWorkspaceResolver = defaultWorkspaceResolver,
  consumeNonce: OAuthStateNonceConsumer = consumeOAuthStateNonceDurable,
): Promise<GoogleCalendarConnectionDto> {
  assertConfigured();
  if (!(await isValidState(input.state, userId, consumeNonce))) {
    throw new AppException(
      400,
      'Sesi koneksi Google Calendar tidak valid atau kedaluwarsa. Silakan ulangi.',
    );
  }
  const grant = await oauth.exchangeCode(input.code);
  if (grant === null || !hasOnlyCalendarWorkspaceScopes(grant.grantedScopes)) {
    throw new AppException(
      400,
      'Google Calendar belum terhubung. Pastikan hanya izin Google Calendar yang diperlukan yang diberikan.',
    );
  }
  const existing = await repo.find(userId);
  const connection: GoogleCalendarConnectionDto = {
    email: grant.email,
    refresh_token_encrypted: encryptSecret(grant.refreshToken),
    granted_scopes: grant.grantedScopes,
    target_workspace_id: existing?.target_workspace_id ?? null,
    default_calendar_id: existing?.default_calendar_id ?? 'primary',
    needs_reconnect: false,
    last_error: null,
  };
  await repo.save(userId, connection);
  await recordAccountAuditLog(audit, resolveDefaultWorkspaceId, {
    user_id: userId,
    entity_type: 'google_calendar',
    entity_id: userId,
    event: 'google_calendar_connected',
    metadata: { email: connection.email },
  });
  return connection;
}

export async function disconnectGoogleCalendar(
  userId: string,
  repo: GoogleCalendarConnectionRepository = supabaseGoogleCalendarConnectionRepository,
  oauth: GoogleCalendarOAuthClient = defaultOAuthClient,
  audit: AuditRecorder = supabaseApprovalsRepository,
  resolveDefaultWorkspaceId: DefaultWorkspaceResolver = defaultWorkspaceResolver,
  shouldRevoke: GoogleRevokeGuard = shouldRevokeGoogleProjectGrant,
): Promise<void> {
  const connection = await repo.find(userId);
  if (connection === null) return;

  await repo.remove(userId);
  await recordAccountAuditLog(audit, resolveDefaultWorkspaceId, {
    user_id: userId,
    entity_type: 'google_calendar',
    entity_id: userId,
    event: 'google_calendar_disconnected',
    metadata: { email: connection.email },
  });
  const canRevoke = await shouldRevoke(userId, 'google_calendar');
  if (!canRevoke) {
    return;
  }
  try {
    await oauth.revokeToken(decryptSecret(connection.refresh_token_encrypted));
  } catch (error: unknown) {
    console.error(
      'Failed to revoke Google Calendar token:',
      error instanceof Error ? error.message : error,
    );
  }
}

export async function updateGoogleCalendarSettings(
  userId: string,
  input: UpdateGoogleCalendarSettingsDto,
  repo: GoogleCalendarConnectionRepository = supabaseGoogleCalendarConnectionRepository,
  workspaceChecker: WorkspaceOwnershipChecker = supabaseWorkspaceOwnershipChecker,
): Promise<GoogleCalendarConnectionDto> {
  const existing = await repo.find(userId);
  if (existing === null) {
    throw new AppException(404, 'Google Calendar belum terhubung.');
  }
  if (input.target_workspace_id !== undefined && input.target_workspace_id !== null) {
    const owned = await workspaceChecker.existsForOwner(input.target_workspace_id, userId);
    if (!owned) {
      throw new AppException(404, 'Workspace tidak ditemukan.');
    }
  }
  const updated = await repo.updateSettings(userId, input);
  if (updated === null) {
    throw new AppException(404, 'Google Calendar belum terhubung.');
  }
  return updated;
}

async function resolveCalendarAccessToken(
  userId: string,
  repo: GoogleCalendarConnectionRepository,
  oauth: GoogleCalendarOAuthClient,
): Promise<{ readonly accessToken: string; readonly defaultCalendarId: string }> {
  assertConfigured();
  const connection = await repo.find(userId);
  if (connection === null) {
    throw new AppException(
      404,
      'Hubungkan Google Calendar terlebih dahulu di Pengaturan > Integrasi.',
    );
  }
  if (connection.needs_reconnect || !hasOnlyCalendarWorkspaceScopes(connection.granted_scopes)) {
    throw new AppException(
      400,
      'Izin Google Calendar belum lengkap. Hubungkan ulang di Pengaturan > Integrasi.',
    );
  }
  try {
    const accessToken = await oauth.refreshAccessToken(
      decryptSecret(connection.refresh_token_encrypted),
    );
    return { accessToken, defaultCalendarId: connection.default_calendar_id };
  } catch (error: unknown) {
    if (error instanceof GoogleCalendarReconnectError) {
      await repo.markReconnect(userId, error.message);
      throw new AppException(401, error.message);
    }
    throw error;
  }
}

export async function listUserGoogleCalendars(
  userId: string,
  repo: GoogleCalendarConnectionRepository = supabaseGoogleCalendarConnectionRepository,
  oauth: GoogleCalendarOAuthClient = defaultOAuthClient,
  client: GoogleCalendarReadClient = defaultReadClient,
): Promise<CalendarListItem[]> {
  const { accessToken } = await resolveCalendarAccessToken(userId, repo, oauth);
  try {
    return await client.listCalendars(accessToken);
  } catch (error: unknown) {
    if (error instanceof GoogleCalendarReconnectError) {
      await repo.markReconnect(userId, error.message);
      throw new AppException(401, error.message);
    }
    throw error;
  }
}

export async function listUserGoogleCalendarEvents(
  userId: string,
  options: ListCalendarEventsOptions = {},
  repo: GoogleCalendarConnectionRepository = supabaseGoogleCalendarConnectionRepository,
  oauth: GoogleCalendarOAuthClient = defaultOAuthClient,
  client: GoogleCalendarReadClient = defaultReadClient,
): Promise<CalendarEventItem[]> {
  const { accessToken, defaultCalendarId } = await resolveCalendarAccessToken(
    userId,
    repo,
    oauth,
  );
  try {
    return await client.listEvents(accessToken, {
      ...options,
      calendarId: options.calendarId ?? defaultCalendarId,
    });
  } catch (error: unknown) {
    if (error instanceof GoogleCalendarReconnectError) {
      await repo.markReconnect(userId, error.message);
      throw new AppException(401, error.message);
    }
    throw error;
  }
}
