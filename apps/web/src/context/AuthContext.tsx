// AuthContext – handles real backend auth with clean 401 cleanup and explicit demo fallback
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
  role: UserRole | string;
  isAuthenticated: boolean;
  isDemoMode: boolean;
  isLoading: boolean;
  authError: string | null;
  login: (emailOrMobile: string, pass: string, options?: { strict?: boolean }) => Promise<void>;
  logout: () => Promise<void>;
  switchRole: (newRole: UserRole | string) => Promise<void>;
  enterDemoMode: (roleOverride?: UserRole | string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD || 'Password123!';

export const DEMO_USERS: Record<string, UserProfile> = {
  [UserRole.SITE_ENGINEER]: {
    id: '11111111-1111-1111-1111-111111111111',
    fullName: 'Rajesh Sharma (Site Engineer)',
    email: 'rajesh.site@epcbillflow.com',
    role: UserRole.SITE_ENGINEER,
    companyId: 'comp-001',
  },
  [UserRole.HQ_APPROVER]: {
    id: '22222222-2222-2222-2222-222222222222',
    fullName: 'Amitabh Sen (HQ Approver)',
    email: 'amitabh.hq@epcbillflow.com',
    role: UserRole.HQ_APPROVER,
    companyId: 'comp-001',
  },
  [UserRole.MANAGEMENT]: {
    id: '33333333-3333-3333-3333-333333333333',
    fullName: 'Vikram Singhania (Director)',
    email: 'vikram.mgmt@epcbillflow.com',
    role: UserRole.MANAGEMENT,
    companyId: 'comp-001',
  },
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const saved = localStorage.getItem('epc_demo_user');
      return saved ? JSON.parse(saved) : DEMO_USERS[UserRole.SITE_ENGINEER];
    } catch {
      return DEMO_USERS[UserRole.SITE_ENGINEER];
    }
  });
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(ApiClient.getToken()));
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const role = user?.role || UserRole.SITE_ENGINEER;
  const isAuthenticated = Boolean(user && hasToken);
  const isDemoMode = Boolean(user && !hasToken);

  useEffect(() => {
    if (user) {
      localStorage.setItem('epc_demo_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('epc_demo_user');
    }
  }, [user]);

  useEffect(() => {
    if (typeof ApiClient.onUnauthorized !== 'function') return;
    return ApiClient.onUnauthorized(() => {
      setHasToken(false);
    });
  }, []);

  const enterDemoMode = useCallback((roleOverride?: UserRole | string) => {
    ApiClient.setToken(null);
    setHasToken(false);
    setAuthError(null);
    const targetRole = (roleOverride || user?.role || UserRole.SITE_ENGINEER) as string;
    setUser(DEMO_USERS[targetRole] ?? DEMO_USERS[UserRole.SITE_ENGINEER]);
  }, [user?.role]);

  const login = async (
    emailOrMobile: string,
    pass: string,
    options?: { strict?: boolean }
  ) => {
    setAuthError(null);
    try {
      const res = await api.login(emailOrMobile, pass);
      if (res.tokens?.accessToken) {
        ApiClient.setToken(res.tokens.accessToken, res.tokens.expiresIn);
        setHasToken(true);
      }
      if (res.user) {
        setUser(res.user);
      }
    } catch (e: any) {
      if (options?.strict) {
        const msg = e?.message || 'Unable to sign in against backend API';
        setAuthError(msg);
        throw e;
      }
      // Offline demo fallback when backend is unreachable or demo password doesn't match
      ApiClient.setToken(null);
      setHasToken(false);
      const demo = Object.values(DEMO_USERS).find(
        (u) => u.email.toLowerCase() === emailOrMobile.toLowerCase()
      );
      setUser(demo ?? DEMO_USERS[UserRole.SITE_ENGINEER]);
    }
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore offline logout failure
    }
    ApiClient.setToken(null);
    setHasToken(false);
    setUser(null);
    localStorage.removeItem('epc_demo_user');
  };

  useEffect(() => {
    let active = true;

    async function initAuth() {
      const existingToken = ApiClient.getToken();
      if (existingToken) {
        try {
          const res = await api.me();
          if (!active) return;
          if (res.user) {
            setUser({
              id: res.user.id,
              fullName: res.user.full_name || res.user.fullName,
              email: res.user.email,
              role: res.user.role_name || res.user.role,
              companyId: res.user.company_id || res.user.companyId,
            });
          }
          setHasToken(true);
        } catch {
          if (!active) return;
          ApiClient.setToken(null);
          setHasToken(false);
          setUser(null);
          localStorage.removeItem('epc_demo_user');
        } finally {
          if (active) setIsLoading(false);
        }
        return;
      }

      // No JWT yet – attempt silent demo bootstrap once; fallback gracefully to Offline Demo Mode
      const targetEmail = user?.email || DEMO_USERS[UserRole.SITE_ENGINEER].email;
      await login(targetEmail, DEMO_PASSWORD);
      if (active) setIsLoading(false);
    }

    initAuth();
    return () => {
      active = false;
    };
  }, []);

  const switchRole = async (newRole: UserRole | string) => {
    const target = DEMO_USERS[newRole as string] || {
      id: `mock-${newRole.toString().toLowerCase()}`,
      fullName: `User (${newRole})`,
      email: `${newRole.toString().toLowerCase()}@epcbillflow.com`,
      role: newRole,
      companyId: 'comp-001',
    };
    setUser(target);
    if (hasToken) {
      await login(target.email, DEMO_PASSWORD);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        isAuthenticated,
        isDemoMode,
        isLoading,
        authError,
        login,
        logout,
        switchRole,
        enterDemoMode,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
