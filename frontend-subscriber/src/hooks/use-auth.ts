'use client';

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from 'react';
import { createElement } from 'react';
import { authService } from '@/services/auth.service';
import { accountService, type AccountUser } from '@/services/account.service';
import type {
  SubscriberProfile,
  LoginPayload,
  RegisterPayload,
} from '@/lib/types';

// ─── Context shape ───────────────────────────────────────────────────────────

interface AuthContextValue {
  /** Subscriber (business / account-level) profile. */
  user: SubscriberProfile | null;
  /**
   * The currently-logged-in human (account_user). Has role, name,
   * email, user_id. Null for legacy pre-multi-user tokens that don't
   * include user_id — those callers can assume owner-equivalent
   * permissions because they're necessarily single-seat accounts.
   */
  me: AccountUser | null;
  isAuthenticated: boolean;
  loading: boolean;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ─── Provider ────────────────────────────────────────────────────────────────

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<SubscriberProfile | null>(null);
  const [me, setMe] = useState<AccountUser | null>(null);
  const [loading, setLoading] = useState(true);

  // Hydrate both the subscriber profile AND the account_user (current
  // human's identity + role) from the existing token on mount.
  useEffect(() => {
    const token = localStorage.getItem('access_token');
    if (!token) {
      setLoading(false);
      return;
    }

    Promise.allSettled([authService.getProfile(), accountService.getMe()])
      .then(([profileRes, meRes]) => {
        if (profileRes.status === 'fulfilled' && profileRes.value.success) {
          setUser(profileRes.value.data);
        }
        if (meRes.status === 'fulfilled' && meRes.value.success) {
          setMe(meRes.value.data);
        }
        // If getProfile failed, the token is invalid → clean up. /account/me
        // can fail benignly (e.g. legacy tokens without user_id) and we
        // just keep `me` null in that case.
        if (profileRes.status === 'rejected' || !profileRes.value?.success) {
          localStorage.removeItem('access_token');
          localStorage.removeItem('refresh_token');
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const res = await accountService.getMe();
      if (res.success) setMe(res.data);
    } catch {
      // legacy/pre-multi-user — leave me as null
    }
  }, []);

  const login = useCallback(
    async (payload: LoginPayload) => {
      const res = await authService.login(payload);
      if (!res.success) {
        throw new Error(res.error?.message || 'Login failed');
      }
      // Tokens are stored by authService.login, now fetch profile + me
      const [profile] = await Promise.all([
        authService.getProfile(),
        refreshMe(),
      ]);
      if (profile.success) {
        setUser(profile.data);
      }
    },
    [refreshMe],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const res = await authService.register(payload);
      if (!res.success) {
        throw new Error(res.error?.message || 'Registration failed');
      }
      setUser(res.data.subscriber);
      await refreshMe();
    },
    [refreshMe],
  );

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
    setMe(null);
  }, []);

  const value: AuthContextValue = {
    user,
    me,
    isAuthenticated: user !== null,
    loading,
    login,
    register,
    logout,
  };

  return createElement(AuthContext.Provider, { value }, children);
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an <AuthProvider>');
  }
  return ctx;
}
