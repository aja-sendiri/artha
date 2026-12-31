import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/config/env';

const OAUTH_CALLBACK_PATHS = new Set([
  '/settings/gmail',
  '/settings/integrations/google',
  '/settings/integrations/google-calendar',
]);

export function shouldDetectSessionInUrl(pathname: string): boolean {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return !OAUTH_CALLBACK_PATHS.has(normalized);
}

export const supabase: SupabaseClient | null =
  env.isSupabaseConfigured && env.supabaseUrl !== null && env.supabaseAnonKey !== null
    ? createClient(env.supabaseUrl, env.supabaseAnonKey, {
        auth: {
          flowType: 'pkce',
          detectSessionInUrl: shouldDetectSessionInUrl(globalThis.location?.pathname ?? ''),
          persistSession: true,
          autoRefreshToken: true,
        },
      })
    : null;
