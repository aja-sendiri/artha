import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { AuthContext, type AuthContextValue } from '@/context/auth-context';
import { fetchAuthConfig, signInWithDemoSession } from '@/lib/auth-actions';
import {
  clearNoLoginSignOut,
  hasNoLoginSignOut,
  markNoLoginSignOut,
} from '@/lib/no-login-storage';
import { supabase } from '@/lib/supabase';

export interface AuthProviderProps {
  readonly children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const isConfigured = supabase !== null;
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(isConfigured);
  const [noLoginMode, setNoLoginMode] = useState<boolean>(false);
  const [demoAuthError, setDemoAuthError] = useState<string | null>(null);
  const [authEvent, setAuthEvent] = useState<AuthChangeEvent | null>(null);

  useEffect(() => {
    const client = supabase;
    if (client === null) {
      return;
    }

    let active = true;
    let resolvedByEvent = false;
    let configChecked = false;
    let demoBootstrapStarted = false;

    const loadConfigPassively = () => {
      if (configChecked) {
        return;
      }
      configChecked = true;
      void fetchAuthConfig().then((config) => {
        if (active) {
          setNoLoginMode(config.noLoginMode);
        }
      });
    };

    const bootstrapUnauthenticated = async () => {
      if (demoBootstrapStarted) {
        return;
      }
      demoBootstrapStarted = true;
      configChecked = true;

      const config = await fetchAuthConfig();
      if (!active) {
        return;
      }
      setNoLoginMode(config.noLoginMode);

      if (!config.noLoginMode || hasNoLoginSignOut()) {
        setLoading(false);
        return;
      }

      const result = await signInWithDemoSession();
      if (!active) {
        return;
      }
      if (result.error !== null) {
        setDemoAuthError(result.error);
        setLoading(false);
        return;
      }
      if (result.session !== null) {
        setDemoAuthError(null);
        setSession(result.session);
      }
      setLoading(false);
    };

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!active) {
        return;
      }

      resolvedByEvent = true;
      setAuthEvent(event);

      if (nextSession !== null) {
        setDemoAuthError(null);
        setSession(nextSession);
        setLoading(false);
        loadConfigPassively();
        return;
      }

      setSession(null);

      if (event === 'SIGNED_OUT') {
        setLoading(false);
        loadConfigPassively();
        return;
      }

      void bootstrapUnauthenticated();
    });

    client.auth
      .getSession()
      .then(({ data }) => {
        if (!active || resolvedByEvent) {
          return;
        }

        if (data.session !== null) {
          setSession(data.session);
          setLoading(false);
          loadConfigPassively();
          return;
        }

        void bootstrapUnauthenticated();
      })
      .catch(() => {
        if (!active || resolvedByEvent) {
          return;
        }

        setSession(null);
        void bootstrapUnauthenticated();
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signInDemo = useCallback(async (): Promise<string | null> => {
    clearNoLoginSignOut();
    setDemoAuthError(null);

    const result = await signInWithDemoSession();
    if (result.error !== null) {
      setDemoAuthError(result.error);
      return result.error;
    }

    if (result.session !== null) {
      setSession(result.session);
      setLoading(false);
    }

    return null;
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    const client = supabase;
    if (client === null) {
      return;
    }

    if (noLoginMode) {
      markNoLoginSignOut();
    }
    setDemoAuthError(null);

    await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    setSession(null);
  }, [noLoginMode]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      isConfigured,
      noLoginMode,
      demoAuthError,
      authEvent,
      isRecoveryMode: authEvent === 'PASSWORD_RECOVERY',
      signInDemo,
      signOut,
    }),
    [session, loading, isConfigured, noLoginMode, demoAuthError, authEvent, signInDemo, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
