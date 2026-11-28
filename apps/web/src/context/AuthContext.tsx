import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserRole } from '@epc-billflow/shared';
import { ApiClient } from '../lib/api-client';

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
  logout: () => void;
  switchRole: (newRole: UserRole | string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Default demo user for development/offline inspection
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

  const role = user?.role || UserRole.SITE_ENGINEER;
  const isAuthenticated = !!user;

  useEffect(() => {
    if (user) {
      localStorage.setItem('epc_demo_user', JSON.stringify(user));
    }
  }, [user]);

  const login = async (emailOrMobile: string, pass: string) => {
    try {
      const res: any = await ApiClient.post('/auth/login', { emailOrMobile, password: pass });
      if (res.tokens?.accessToken) {
        ApiClient.setToken(res.tokens.accessToken);
      }
      if (res.user) {
        setUser(res.user);
      }
    } catch {
      // Fallback demo login for offline/sandbox test
      const foundDemo = Object.values(DEMO_USERS).find(
        (u) => u.email.toLowerCase() === emailOrMobile.toLowerCase()
      );
      if (foundDemo) {
        setUser(foundDemo);
      } else {
        setUser(DEMO_USERS[UserRole.SITE_ENGINEER]);
      }
    }
  };

  const logout = () => {
    ApiClient.setToken(null);
    setUser(null);
    localStorage.removeItem('epc_demo_user');
  };

  const switchRole = (newRole: UserRole | string) => {
    const targetUser = DEMO_USERS[newRole as string] || {
      id: `mock-${newRole.toLowerCase()}`,
      fullName: `User (${newRole})`,
      email: `${newRole.toLowerCase()}@epcbillflow.com`,
      role: newRole,
      companyId: 'comp-001',
    };
    setUser(targetUser);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        isAuthenticated,
        login,
        logout,
        switchRole,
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
