import { afterEach, describe, expect, mock, test } from 'bun:test';
import { ApiError } from '@/lib/api-client';
import { resolveBooleanEnv } from '@/config/env';
import {
  clearNoLoginSignOut,
  hasNoLoginSignOut,
  markNoLoginSignOut,
} from '@/lib/no-login-storage';

const setSessionMock = mock(
  async (_session: { readonly access_token: string; readonly refresh_token: string }) => ({
    data: {
      session: {
        access_token: 'demo-access',
        refresh_token: 'demo-refresh',
        user: { id: 'demo-user-id' },
      } as { readonly access_token: string; readonly refresh_token: string; readonly user: { readonly id: string } } | null,
      user: { id: 'demo-user-id' } as { readonly id: string } | null,
    },
    error: null as { readonly message: string } | null,
  }),
);

mock.module('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      refreshSession: async () => ({ data: { session: null, user: null }, error: null }),
      signOut: async () => ({ error: null }),
      setSession: setSessionMock,
    },
  },
}));

const {
  fetchAuthConfig,
  getDemoSignInError,
  isAuthConfigData,
  isDemoSessionData,
  signInWithDemoSession,
} = await import('@/lib/auth-actions');

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key) {
      return store.get(key) ?? null;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key) {
      store.delete(key);
    },
    setItem(key, value) {
      store.set(key, value);
    },
  };
}

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  setSessionMock.mockClear();
  setSessionMock.mockImplementation(async () => ({
    data: {
      session: {
        access_token: 'demo-access',
        refresh_token: 'demo-refresh',
        user: { id: 'demo-user-id' },
      },
      user: { id: 'demo-user-id' },
    },
    error: null,
  }));
});

describe('auth no-login helpers', () => {
  test('resolveBooleanEnv parses only explicit true/false strings', () => {
    expect(resolveBooleanEnv(undefined, false)).toBe(false);
    expect(resolveBooleanEnv('', true)).toBe(true);
    expect(resolveBooleanEnv('true', false)).toBe(true);
    expect(resolveBooleanEnv(' TRUE ', false)).toBe(true);
    expect(resolveBooleanEnv('false', true)).toBe(false);
    expect(resolveBooleanEnv('yes', false)).toBe(false);
    expect(resolveBooleanEnv(true, false)).toBe(false);
  });

  test('no-login-storage persists opt-out flag and handles null storage', () => {
    expect(hasNoLoginSignOut(null)).toBe(false);
    expect(() => markNoLoginSignOut(null)).not.toThrow();
    expect(() => clearNoLoginSignOut(null)).not.toThrow();

    const storage = createMemoryStorage();
    expect(hasNoLoginSignOut(storage)).toBe(false);
    markNoLoginSignOut(storage);
    expect(hasNoLoginSignOut(storage)).toBe(true);
    clearNoLoginSignOut(storage);
    expect(hasNoLoginSignOut(storage)).toBe(false);
  });

  test('runtime guards validate auth config and demo session payloads', () => {
    expect(isAuthConfigData({ no_login_mode: true })).toBe(true);
    expect(isAuthConfigData({ no_login_mode: false })).toBe(true);
    expect(isAuthConfigData({ no_login_mode: 'true' })).toBe(false);
    expect(isAuthConfigData(null)).toBe(false);

    expect(
      isDemoSessionData({
        access_token: 'abc',
        refresh_token: 'def',
        expires_in: 3600,
        expires_at: null,
      }),
    ).toBe(true);
    expect(
      isDemoSessionData({
        access_token: '',
        refresh_token: 'def',
        expires_in: 3600,
        expires_at: null,
      }),
    ).toBe(false);
    expect(
      isDemoSessionData({
        access_token: 'abc',
        refresh_token: 'def',
        expires_in: Number.NaN,
        expires_at: 123,
      }),
    ).toBe(false);
  });

  test('getDemoSignInError maps statuses to Bahasa Indonesia copy', () => {
    expect(getDemoSignInError(new ApiError('limit', 429))).toBe(
      'Terlalu banyak permintaan sesi demo. Coba lagi sebentar.',
    );
    expect(getDemoSignInError(new ApiError('missing', 404))).toBe(
      'Mode masuk otomatis sedang tidak aktif.',
    );
    expect(getDemoSignInError(new Error('network'))).toBe('Gagal membuat sesi demo. Coba lagi.');
  });

  test('fetchAuthConfig returns server flag and falls back to false on failure', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ success: true, message: 'OK', data: { no_login_mode: true } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as unknown as typeof fetch;

    expect(await fetchAuthConfig(new AbortController().signal)).toEqual({ noLoginMode: true });

    globalThis.fetch = (async () =>
      new Response('not json', { status: 500 })) as unknown as typeof fetch;

    expect(await fetchAuthConfig(new AbortController().signal)).toEqual({ noLoginMode: false });

    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;

    expect(await fetchAuthConfig(new AbortController().signal)).toEqual({ noLoginMode: false });
  });

  test('signInWithDemoSession calls supabase setSession and handles errors', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          success: true,
          message: 'Demo session created',
          data: {
            access_token: 'demo-access',
            refresh_token: 'demo-refresh',
            expires_in: 3600,
            expires_at: 1800000000,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as unknown as typeof fetch;

    const ok = await signInWithDemoSession();
    expect(ok.error).toBeNull();
    expect(ok.session).not.toBeNull();
    expect(setSessionMock.mock.calls).toEqual([
      [{ access_token: 'demo-access', refresh_token: 'demo-refresh' }],
    ]);

    setSessionMock.mockImplementationOnce(async () => ({
      data: { session: null, user: null },
      error: { message: 'bad token' },
    }));
    const setErr = await signInWithDemoSession();
    expect(setErr.session).toBeNull();
    expect(setErr.error).toBe('Sesi demo gagal diaktifkan. Coba lagi.');

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ success: false, message: 'Too many requests' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      })) as unknown as typeof fetch;

    const limited = await signInWithDemoSession();
    expect(limited.session).toBeNull();
    expect(limited.error).toBe('Terlalu banyak permintaan sesi demo. Coba lagi sebentar.');
  });
});
