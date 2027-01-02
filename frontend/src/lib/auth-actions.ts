import type {
  AuthOtpResponse,
  AuthResponse,
  OAuthResponse,
  Session,
} from '@supabase/supabase-js';
import { ApiError, apiRequest, isPlainObject } from '@/lib/api-client';
import { buildOAuthCallbackUrl } from '@/lib/auth-redirect';
import { supabase } from '@/lib/supabase';

const AUTH_CONFIG_TIMEOUT_MS = 5_000;

export interface AuthConfigData {
  readonly no_login_mode: boolean;
}

export interface DemoSessionData {
  readonly access_token: string;
  readonly refresh_token: string;
  readonly expires_in: number;
  readonly expires_at: number | null;
}

export interface DemoSignInResult {
  readonly session: Session | null;
  readonly error: string | null;
}

export type GoogleSignInResult = OAuthResponse | { readonly error: Error };
export type EmailOtpSendResult = AuthOtpResponse | { readonly data: { readonly user: null; readonly session: null }; readonly error: Error };
export type EmailOtpVerifyResult = AuthResponse | { readonly data: { readonly user: null; readonly session: null }; readonly error: Error };

function unconfiguredAuthError(): { readonly data: { readonly user: null; readonly session: null }; readonly error: Error } {
  return {
    data: { user: null, session: null },
    error: new Error('Supabase authentication is not configured.'),
  };
}

export async function signInWithGoogle(nextPath?: string): Promise<GoogleSignInResult> {
  if (supabase === null) {
    return { error: new Error('Supabase authentication is not configured.') };
  }

  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: buildOAuthCallbackUrl(nextPath),
    },
  });
}

export async function signInWithPassword(email: string, password: string): Promise<string | null> {
  if (supabase === null) {
    return 'Layanan masuk belum dikonfigurasi.';
  }

  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  return getPasswordSignInError(error);
}

export function getPasswordSignInError(error: { readonly code?: string } | null): string | null {
  if (error === null) return null;
  return error.code === 'invalid_credentials'
    ? 'Email atau kata sandi salah.'
    : 'Gagal masuk dengan kata sandi. Coba lagi.';
}

export async function sendEmailOtp(email: string, nextPath?: string): Promise<EmailOtpSendResult> {
  if (supabase === null) {
    return unconfiguredAuthError();
  }

  return supabase.auth.signInWithOtp({
    email: email.trim(),
    options: {
      shouldCreateUser: true,
      emailRedirectTo: buildOAuthCallbackUrl(nextPath),
    },
  });
}

export async function verifyEmailOtp(email: string, token: string): Promise<EmailOtpVerifyResult> {
  if (supabase === null) {
    return unconfiguredAuthError();
  }

  return supabase.auth.verifyOtp({
    email: email.trim(),
    token: token.trim(),
    type: 'email',
  });
}

export function isAuthConfigData(data: unknown): data is AuthConfigData {
  return isPlainObject(data) && typeof data.no_login_mode === 'boolean';
}

export function isDemoSessionData(data: unknown): data is DemoSessionData {
  if (!isPlainObject(data)) {
    return false;
  }
  const hasAccessToken = typeof data.access_token === 'string' && data.access_token.trim() !== '';
  const hasRefreshToken =
    typeof data.refresh_token === 'string' && data.refresh_token.trim() !== '';
  const hasExpiresIn = typeof data.expires_in === 'number' && Number.isFinite(data.expires_in);
  const hasExpiresAt =
    data.expires_at === null ||
    (typeof data.expires_at === 'number' && Number.isFinite(data.expires_at));
  return hasAccessToken && hasRefreshToken && hasExpiresIn && hasExpiresAt;
}

export function getDemoSignInError(error: unknown): string {
  if (error instanceof ApiError && error.status === 429) {
    return 'Terlalu banyak permintaan sesi demo. Coba lagi sebentar.';
  }
  if (error instanceof ApiError && error.status === 404) {
    return 'Mode masuk otomatis sedang tidak aktif.';
  }
  return 'Gagal membuat sesi demo. Coba lagi.';
}

let pendingAuthConfigRequest: Promise<{ readonly noLoginMode: boolean }> | null = null;

export async function fetchAuthConfig(
  signal?: AbortSignal,
): Promise<{ readonly noLoginMode: boolean }> {
  if (signal === undefined && pendingAuthConfigRequest !== null) {
    return pendingAuthConfigRequest;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, AUTH_CONFIG_TIMEOUT_MS);
  const handleExternalAbort = () => {
    controller.abort();
  };
  if (signal !== undefined) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', handleExternalAbort, { once: true });
    }
  }

  const promise = apiRequest('/api/auth/config', isAuthConfigData, {
    silent: true,
    signal: controller.signal,
  })
    .then((data) => ({ noLoginMode: data.no_login_mode }))
    .catch(() => ({ noLoginMode: false }))
    .finally(() => {
      clearTimeout(timer);
      if (signal !== undefined) {
        signal.removeEventListener('abort', handleExternalAbort);
      }
      if (pendingAuthConfigRequest === promise) {
        pendingAuthConfigRequest = null;
      }
    });

  if (signal === undefined) {
    pendingAuthConfigRequest = promise;
  }

  return promise;
}

export async function requestDemoSession(): Promise<DemoSessionData> {
  return apiRequest('/api/auth/demo', isDemoSessionData, {
    method: 'POST',
    silent: true,
  });
}

let pendingDemoSignIn: Promise<DemoSignInResult> | null = null;

export async function signInWithDemoSession(): Promise<DemoSignInResult> {
  if (supabase === null) {
    return {
      session: null,
      error: 'Layanan masuk belum dikonfigurasi.',
    };
  }

  if (pendingDemoSignIn !== null) {
    return pendingDemoSignIn;
  }

  const client = supabase;
  const promise = (async (): Promise<DemoSignInResult> => {
    try {
      const tokens = await requestDemoSession();
      const { data, error } = await client.auth.setSession({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
      });
      if (error !== null || data.session === null) {
        return {
          session: null,
          error: 'Sesi demo gagal diaktifkan. Coba lagi.',
        };
      }
      return {
        session: data.session,
        error: null,
      };
    } catch (error: unknown) {
      return {
        session: null,
        error: getDemoSignInError(error),
      };
    }
  })().finally(() => {
    if (pendingDemoSignIn === promise) {
      pendingDemoSignIn = null;
    }
  });

  pendingDemoSignIn = promise;
  return promise;
}
