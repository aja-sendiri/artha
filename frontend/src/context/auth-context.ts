import { createContext, useContext } from 'react';
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';

export interface AuthContextValue {
  readonly session: Session | null;
  readonly user: User | null;
  readonly loading: boolean;
  readonly isConfigured: boolean;
  readonly noLoginMode: boolean;
  readonly demoAuthError: string | null;
  readonly authEvent: AuthChangeEvent | null;
  readonly isRecoveryMode: boolean;
  readonly signInDemo: () => Promise<string | null>;
  readonly signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error('useAuth must be used within AuthProvider');
  }

  return context;
}
