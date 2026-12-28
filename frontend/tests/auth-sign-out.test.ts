import { describe, expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useAuth } from '@/context/auth-context';

const signOutRequest = mock(async (_options?: { readonly scope: string }) => ({ error: null }));

mock.module('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      refreshSession: async () => ({ data: { session: null, user: null }, error: null }),
      signOut: signOutRequest,
    },
  },
}));

const { AuthProvider } = await import('@/context/AuthContext');

describe('AuthProvider signOut', () => {
  test('signs out this device only, so shared demo sessions stay active', async () => {
    let signOut: (() => Promise<void>) | undefined;
    function Probe() {
      signOut = useAuth().signOut;
      return null;
    }
    renderToStaticMarkup(createElement(AuthProvider, null, createElement(Probe)));

    await signOut?.();

    expect(signOutRequest.mock.calls).toEqual([[{ scope: 'local' }]]);
  });
});
