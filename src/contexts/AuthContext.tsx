import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthUser, Organisation, UserRole } from '../types/domain';
import {
  apiRequest,
  setInMemoryTokens,
  setOnSessionExpired,
} from '../services/apiClient';

interface AuthContextValue {
  user: AuthUser | null;
  organisation: Organisation | null;
  loading: boolean;
  refreshSession: () => Promise<void>;
  setAuthenticatedSession: (
    user: AuthUser,
    token: string,
    org?: Organisation | null,
    refreshToken?: string
  ) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function getDashboardPathForRole(role: UserRole): string {
  switch (role) {
    case 'DONOR':
      return '/dashboard/donor';
    case 'SHELTER':
      return '/dashboard/shelter';
    case 'COLLECTION_MANAGER':
      return '/dashboard/collection-centre';
    case 'VOLUNTEER':
      return '/dashboard/volunteer';
    case 'ORGANISATION_ADMIN':
    case 'NGO_ADMIN':
      return '/dashboard/organisation';
    case 'PLATFORM_ADMIN':
      return '/dashboard/admin';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organisation, setOrganisation] = useState<Organisation | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<{
        authenticated: boolean;
        user: AuthUser | null;
        organisation?: Organisation | null;
        token?: string;
      }>('/auth/session', { skipAuthRefresh: true });
      if (data.token) {
        setInMemoryTokens(data.token);
      }
      if (data.authenticated && data.user) {
        setUser(data.user);
        setOrganisation(data.organisation || null);
      } else {
        setUser(null);
        setOrganisation(null);
      }
    } catch {
      setUser(null);
      setOrganisation(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOnSessionExpired(() => {
      setUser(null);
      setOrganisation(null);
    });
    void refreshSession();
    return () => setOnSessionExpired(null);
  }, [refreshSession]);

  const setAuthenticatedSession = useCallback(
    (nextUser: AuthUser, token: string, org?: Organisation | null, refreshToken?: string) => {
      setInMemoryTokens(token, refreshToken);
      setUser(nextUser);
      if (org !== undefined) {
        setOrganisation(org);
      } else {
        void refreshSession();
      }
    },
    [refreshSession]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', skipAuthRefresh: true });
    } finally {
      setInMemoryTokens(null, null);
      setUser(null);
      setOrganisation(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, organisation, loading, refreshSession, setAuthenticatedSession, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
