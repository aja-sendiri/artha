export interface AppEnv {
  readonly apiUrl: string;
  readonly supabaseUrl: string | null;
  readonly supabaseAnonKey: string | null;
  readonly supportEmail: string | null;
  readonly isSupabaseConfigured: boolean;
  readonly enablePasswordSignIn: boolean;
}

const DEFAULT_API_URL = 'http://localhost:3000';
const SUPPORT_EMAIL_PATTERN = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

function resolveApiUrl(): string {
  const rawUrl: unknown = import.meta.env.VITE_API_URL;
  if (typeof rawUrl !== 'string') {
    return DEFAULT_API_URL;
  }

  const trimmed = rawUrl.trim();
  if (trimmed === '') {
    return DEFAULT_API_URL;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_API_URL;
    }

    if (parsed.username !== '' || parsed.password !== '') {
      return DEFAULT_API_URL;
    }

    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return DEFAULT_API_URL;
  }
}

function resolveSupabaseUrl(): string | null {
  const rawUrl: unknown = import.meta.env.VITE_SUPABASE_URL;
  if (typeof rawUrl !== 'string') {
    return null;
  }

  const trimmed = rawUrl.trim();
  if (trimmed === '') {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    if (parsed.username !== '' || parsed.password !== '') {
      return null;
    }

    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

function resolveSupabaseAnonKey(): string | null {
  const rawKey: unknown = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (typeof rawKey !== 'string') {
    return null;
  }

  const trimmed = rawKey.trim();
  return trimmed === '' ? null : trimmed;
}

function resolveSupportEmail(): string | null {
  const rawEmail: unknown = import.meta.env.VITE_SUPPORT_EMAIL;
  if (typeof rawEmail !== 'string') {
    return null;
  }

  const trimmed = rawEmail.trim();
  if (trimmed === '' || trimmed.length > 254 || !SUPPORT_EMAIL_PATTERN.test(trimmed)) {
    return null;
  }

  return trimmed;
}

export function resolveBooleanEnv(rawValue: unknown, fallback = false): boolean {
  if (typeof rawValue !== 'string') {
    return fallback;
  }

  const trimmed = rawValue.trim().toLowerCase();
  if (trimmed === 'true') {
    return true;
  }
  if (trimmed === 'false') {
    return false;
  }
  return fallback;
}

const supabaseUrl = resolveSupabaseUrl();
const supabaseAnonKey = resolveSupabaseAnonKey();

export const env: AppEnv = {
  apiUrl: resolveApiUrl(),
  supabaseUrl,
  supabaseAnonKey,
  supportEmail: resolveSupportEmail(),
  isSupabaseConfigured: supabaseUrl !== null && supabaseAnonKey !== null,
  enablePasswordSignIn: resolveBooleanEnv(import.meta.env.VITE_ENABLE_PASSWORD_SIGN_IN, false),
};
