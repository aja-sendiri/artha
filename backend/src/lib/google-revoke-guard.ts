import { getSupabaseAdmin } from './supabase.js';

export type ActiveGoogleConnectorKind =
  | 'gmail'
  | 'google_workspace'
  | 'google_calendar';

export interface GoogleRevokeGuardCheckers {
  readonly gmail: (userId: string) => Promise<boolean>;
  readonly google_workspace: (userId: string) => Promise<boolean>;
  readonly google_calendar: (userId: string) => Promise<boolean>;
}

export type GoogleRevokeGuard = (
  userId: string,
  disconnecting: ActiveGoogleConnectorKind,
) => Promise<boolean>;

async function hasConnectionRow(table: string, userId: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin()
    .from(table)
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    throw new Error(`Failed checking ${table}: ${error.message}`);
  }
  return data !== null;
}

const defaultCheckers: GoogleRevokeGuardCheckers = {
  gmail: (userId) => hasConnectionRow('gmail_connections', userId),
  google_workspace: (userId) => hasConnectionRow('google_workspace_connections', userId),
  google_calendar: (userId) => hasConnectionRow('google_calendar_connections', userId),
};

export async function shouldRevokeGoogleProjectGrant(
  userId: string,
  disconnecting: ActiveGoogleConnectorKind,
  checkers: GoogleRevokeGuardCheckers = defaultCheckers,
): Promise<boolean> {
  const siblingKinds = (
    ['gmail', 'google_workspace', 'google_calendar'] as const
  ).filter((kind) => kind !== disconnecting);

  for (const kind of siblingKinds) {
    try {
      if (await checkers[kind](userId)) {
        return false;
      }
    } catch (error: unknown) {
      console.warn(
        JSON.stringify({
          event: 'google_revoke_guard_check_failed',
          connector: kind,
          reason: error instanceof Error ? error.message : 'unknown',
        }),
      );
      return false;
    }
  }
  return true;
}
