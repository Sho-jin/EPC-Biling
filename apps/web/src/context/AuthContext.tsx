import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { UserRole } from '@epc-billflow/shared';
import { ApiClient, api } from '../lib/api-client';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  role: UserRole | string;
  companyId: string;
}

interface AuthContextType {
  user: UserProfile | null;
  role: UserRole | string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  authError: string | null;
  login: (emailOrMobile: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function normalizeUser(raw: any): UserProfile {
  if (!raw?.id || !raw?.email || !(raw.role_name || raw.role) || !(raw.company_id || raw.companyId)) {
    throw new Error('The authentication server returned an incomplete user profile.');
  }
  return {
    id: raw.id,
    fullName: raw.full_name || raw.fullName || raw.email,
    email: raw.email,
    role: raw.role_name || raw.role,
    companyId: raw.company_id || raw.companyId,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearSession = useCallback(() => {
    ApiClient.setToken(null);
    setUser(null);
  }, []);

  const login = useCallback(async (emailOrMobile: string, password: string) => {
    setAuthError(null);
    try {
      if (!emailOrMobile.trim() || !password) {
        throw new Error('Enter your registered email/mobile and password.');
      }
      const response = await api.login(emailOrMobile.trim(), password);
      if (!response?.tokens?.accessToken || !response.user) {
        throw new Error('The server returned an invalid sign-in response.');
      }
      setUser(normalizeUser(response.user));
    } catch (error: any) {
      clearSession();
      const message = error?.message || 'Unable to sign in. Please try again.';
      setAuthError(message);
      throw error;
    }
  }, [clearSession]);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Local sign-out must still complete if the API is unreachable.
    } finally {
      clearSession();
      setAuthError(null);
    }
  }, [clearSession]);

  useEffect(() => {
    let active = true;
    const unsubscribe = ApiClient.onUnauthorized(() => {
      if (active) {
        setUser(null);
        setAuthError('Your session has expired. Please sign in again.');
      }
    });

    const restoreSession = async () => {
      try {
        // The refresh cookie is HttpOnly. It can restore a session even when the
        // short-lived access token is missing or expired after a browser restart.
        if (!ApiClient.getToken()) await api.refresh();
        let response;
        try {
          response = await api.me();
        } catch {
          await api.refresh();
          response = await api.me();
        }
        if (active && response.user) {
          setUser(normalizeUser(response.user));
          setAuthError(null);
        } else if (active) {
          clearSession();
        }
      } catch {
        if (active) clearSession();
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void restoreSession();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [clearSession]);

  const isAuthenticated = Boolean(user && ApiClient.getToken());

  return (
    <AuthContext.Provider value={{
      user,
      role: user?.role ?? null,
      isAuthenticated,
      isLoading,
      authError,
      login,
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
