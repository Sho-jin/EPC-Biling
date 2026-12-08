import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '../AuthContext';
import { api } from '../../lib/api-client';

vi.mock('../../lib/api-client', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    ApiClient: {
      getToken: vi.fn(() => 'dummy-token'),
      setToken: vi.fn(),
      refresh: vi.fn(),
      onUnauthorized: vi.fn(() => () => {}),
    },
    api: {
      login: vi.fn(),
      logout: vi.fn(),
      me: vi.fn(),
    },
  };
});

const TestComponent = () => {
  const { user, login, logout, isAuthenticated } = useAuth();
  return (
    <div>
      <div data-testid="user-id">{user?.id ?? 'none'}</div>
      <div data-testid="auth-status">{isAuthenticated ? 'auth' : 'no-auth'}</div>
      <button onClick={() => login('demo@example.com', 'pass')}>Login</button>
      <button onClick={logout}>Logout</button>
    </div>
  );
};

describe('AuthContext', () => {
  afterEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  test('login succeeds with backend response', async () => {
    (api.me as any).mockResolvedValue({
      user: { id: 'user-1', fullName: 'Demo User', email: 'demo@example.com', role: 'SITE_ENGINEER', companyId: 'comp-001' },
    });
    (api.login as any).mockResolvedValue({
      tokens: { accessToken: 'token-123', expiresIn: 3600 },
      user: { id: 'user-1', fullName: 'Demo User', email: 'demo@example.com', role: 'SITE_ENGINEER', companyId: 'comp-001' },
    });
    render(
      <AuthProvider>
        <TestComponent />
      </AuthProvider>
    );
    screen.getByText('Login').click();
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('user-1'));
    expect(screen.getByTestId('auth-status')).toHaveTextContent('auth');
  });

  test('login fallback to demo user on network error', async () => {
    (api.me as any).mockResolvedValue({ user: null });
    (api.login as any).mockRejectedValue(new Error('Network'));
    render(
      <AuthProvider>
        <TestComponent />
      </AuthProvider>
    );
    screen.getByText('Login').click();
    await waitFor(() => expect(screen.getByTestId('user-id')).not.toHaveTextContent('none'));
    expect(screen.getByTestId('user-id')).toHaveTextContent('11111111-1111-1111-1111-111111111111');
  });

  test('401 response triggers session cleanup', async () => {
    localStorage.setItem(
      'epc_demo_user',
      JSON.stringify({ id: 'user-2', fullName: 'Old', email: '', role: 'SITE_ENGINEER', companyId: '' })
    );
    (api.me as any).mockRejectedValue({ response: { status: 401 } });
    render(
      <AuthProvider>
        <TestComponent />
      </AuthProvider>
    );
    await waitFor(() => expect(screen.getByTestId('auth-status')).toHaveTextContent('no-auth'));
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('none'));
  });
});
