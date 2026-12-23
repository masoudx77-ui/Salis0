import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { PublicUser, SelfLevel } from '../../shared/types';
import { apiRequest, setMemoryAuthToken } from '../lib/api';

interface AuthContextValue {
  user: PublicUser | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  login: (email: string, password: string) => Promise<PublicUser>;
  signup: (name: string, email: string, password: string) => Promise<PublicUser>;
  logout: () => Promise<void>;
  saveOnboarding: (input: {
    targetBand: number;
    examDate: string | null;
    selfLevel: SelfLevel;
  }) => Promise<PublicUser>;
  updateSettings: (input: {
    keepAudioHistory?: boolean;
    privacyNoticeAccepted?: boolean;
  }) => Promise<PublicUser>;
  deleteAccount: (password: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: PublicUser | null }>('/api/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiRequest<{ user: PublicUser; token?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (data.token) setMemoryAuthToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const signup = useCallback(async (name: string, email: string, password: string) => {
    const data = await apiRequest<{ user: PublicUser; token?: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    if (data.token) setMemoryAuthToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } finally {
      setMemoryAuthToken(null);
      setUser(null);
    }
  }, []);

  const saveOnboarding = useCallback(
    async (input: { targetBand: number; examDate: string | null; selfLevel: SelfLevel }) => {
      const data = await apiRequest<{ user: PublicUser }>('/api/auth/onboarding', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setUser(data.user);
      return data.user;
    },
    []
  );

  const updateSettings = useCallback(
    async (input: { keepAudioHistory?: boolean; privacyNoticeAccepted?: boolean }) => {
      const data = await apiRequest<{ user: PublicUser }>('/api/auth/settings', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setUser(data.user);
      return data.user;
    },
    []
  );

  const deleteAccount = useCallback(async (password: string) => {
    await apiRequest<{ ok: boolean }>('/api/auth/account', {
      method: 'DELETE',
      body: JSON.stringify({ password }),
    });
    setMemoryAuthToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        refreshUser,
        login,
        signup,
        logout,
        saveOnboarding,
        updateSettings,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
