// AuthContext – handles real backend auth with fallback demo users
import React, { createContext, useContext, useState, useEffect } from 'react';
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
  isLoading: boolean;
  login: (emailOrMobile: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  switchRole: (newRole: UserRole | string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Replace with your seeded backend demo password (or VITE_DEMO_PASSWORD)
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD || 'Password123!';

// Demo users – used to bootstrap a real session or fall back offline
const DEMO_USERS: Record<string, UserProfile> = {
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
    const saved = localStorage.getItem('epc_demo_user');
    return saved ? JSON.parse(saved) : DEMO_USERS[UserRole.SITE_ENGINEER];
  });
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(ApiClient.getToken()));
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const role = user?.role || UserRole.SITE_ENGINEER;
  // Only true when a real backend JWT exists
  const isAuthenticated = Boolean(user && hasToken);

  useEffect(() => {
    if (user) {
      localStorage.setItem('epc_demo_user', JSON.stringify(user));
    }
  }, [user]);

  const login = async (emailOrMobile: string, pass: string) => {
    try {
      const res = await api.login(emailOrMobile, pass);
      if (res.tokens?.accessToken) {
        ApiClient.setToken(res.tokens.accessToken, res.tokens.expiresIn);
        setHasToken(true);
      }
      if (res.user) {
        setUser(res.user);
      }
    } catch (e) {
      // Backend unreachable or invalid demo credentials – keep offline profile without token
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
    } catch {}
    ApiClient.setToken(null);
    setHasToken(false);
    setUser(null);
    localStorage.removeItem('epc_demo_user');
  };

  // On mount: validate existing JWT, or exchange the active demo email for a real JWT
  useEffect(() => {
    let active = true;

    async function initAuth() {
      const existingToken = ApiClient.getToken();
      if (existingToken) {
        try {
          const res = await api.me();
          if (!active) return;
          if (res.user) setUser(res.user);
          setHasToken(true);
        } catch {
          if (!active) return;
          ApiClient.setToken(null);
          setHasToken(false);
        } finally {
          if (active) setIsLoading(false);
        }
        return;
      }

      // No JWT yet – authenticate the current demo profile against Render
      const targetEmail = user?.email || DEMO_USERS[UserRole.SITE_ENGINEER].email;
      await login(targetEmail, DEMO_PASSWORD);
      if (active) setIsLoading(false);
    }

    initAuth();
    return () => {
      active = false;
    };
  }, []);

  // Switch role – authenticate as the corresponding backend user so API calls stay authorized
  const switchRole = async (newRole: UserRole | string) => {
    const target = DEMO_USERS[newRole as string] || {
      id: `mock-${newRole.toString().toLowerCase()}`,
      fullName: `User (${newRole})`,
      email: `${newRole.toString().toLowerCase()}@epcbillflow.com`,
      role: newRole,
      companyId: 'comp-001',
    };
    setUser(target);
    await login(target.email, DEMO_PASSWORD);
  };

  return (
    <AuthContext.Provider
      value={{ user, role, isAuthenticated, isLoading, login, logout, switchRole }}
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