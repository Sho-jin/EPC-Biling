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
  login: (emailOrMobile: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  switchRole: (newRole: UserRole | string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Demo users – used when backend is unreachable or for offline dev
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
  // Initialise from persisted demo user or default demo
  const [user, setUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('epc_demo_user');
    return saved ? JSON.parse(saved) : DEMO_USERS[UserRole.SITE_ENGINEER];
  });

  const role = user?.role || UserRole.SITE_ENGINEER;
  const isAuthenticated = !!user;

  // Persist demo user on change
  useEffect(() => {
    if (user) {
      localStorage.setItem('epc_demo_user', JSON.stringify(user));
    }
  }, [user]);

  // Login – real backend call; falls back to demo on network error
  const login = async (emailOrMobile: string, pass: string) => {
    try {
      const res = await api.login(emailOrMobile, pass);
      if (res.tokens?.accessToken) {
        // Pass expiresIn if available to schedule automatic refresh
        ApiClient.setToken(res.tokens.accessToken, res.tokens.expiresIn);
      }
      if (res.user) {
        setUser(res.user);
      }
    } catch (e) {
      // Backend unreachable – use matching demo user if email matches
      const demo = Object.values(DEMO_USERS).find(
        (u) => u.email.toLowerCase() === emailOrMobile.toLowerCase()
      );
      setUser(demo ?? DEMO_USERS[UserRole.SITE_ENGINEER]);
    }
  };

  // Logout – clear token and user state
  const logout = async () => {
    try {
      await api.logout();
    } catch {}
    ApiClient.setToken(null);
    setUser(null);
    localStorage.removeItem('epc_demo_user');
  };

  // On mount, verify existing token via /auth/me
  useEffect(() => {
    if (ApiClient.getToken()) {
      api
        .me()
        .then((res) => {
          if (res.user) setUser(res.user);
        })
        .catch(() => {
          // Token invalid or backend error – clear session
          setUser(null);
          ApiClient.setToken(null);
        });
    }
  }, []);

  // Switch role – for demo UI only
  const switchRole = (newRole: UserRole | string) => {
    const target = DEMO_USERS[newRole as string] || {
      id: `mock-${newRole.toString().toLowerCase()}`,
      fullName: `User (${newRole})`,
      email: `${newRole.toString().toLowerCase()}@epcbillflow.com`,
      role: newRole,
      companyId: 'comp-001',
    };
    setUser(target);
  };

  return (
    <AuthContext.Provider value={{ user, role, isAuthenticated, login, logout, switchRole }}>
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
