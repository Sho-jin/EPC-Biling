import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController session endpoints', () => {
  let controller: AuthController;
  let authService: jest.Mocked<Pick<AuthService, 'login' | 'refreshTokens' | 'revokeSession' | 'validateUser'>>;
  let response: any;

  beforeEach(() => {
    authService = {
      login: jest.fn(),
      refreshTokens: jest.fn(),
      revokeSession: jest.fn(),
      validateUser: jest.fn(),
    };
    controller = new AuthController(authService as unknown as AuthService);
    response = {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    };
    delete process.env.NODE_ENV;
  });

  it('sets an HttpOnly refresh cookie on login and returns the CSRF token', async () => {
    authService.login.mockResolvedValue({
      tokens: {
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        expiresIn: 900,
        csrfToken: 'csrf-token',
      },
      user: { id: 'user-1', email: 'user@example.com' },
    } as any);

    const result = await controller.login(
      { emailOrMobile: 'user@example.com', password: 'password' },
      { headers: { 'user-agent': 'jest' }, ip: '127.0.0.1' } as any,
      response,
    );

    expect(response.cookie).toHaveBeenCalledWith(
      'epc_refresh_token',
      'refresh-token',
      expect.objectContaining({ httpOnly: true, path: '/api/v1/auth', sameSite: 'lax' }),
    );
    expect(result).toEqual({
      tokens: { accessToken: 'access-token', expiresIn: 900 },
      csrfToken: 'csrf-token',
      user: { id: 'user-1', email: 'user@example.com' },
    });
  });

  it('uses secure cross-site cookie attributes in production', async () => {
    process.env.NODE_ENV = 'production';
    authService.login.mockResolvedValue({
      tokens: { accessToken: 'a', refreshToken: 'r', expiresIn: 900, csrfToken: 'c' },
      user: { id: 'user-1' },
    } as any);

    await controller.login(
      { emailOrMobile: 'user@example.com', password: 'password' },
      { headers: {}, ip: '127.0.0.1' } as any,
      response,
    );

    expect(response.cookie).toHaveBeenCalledWith(
      'epc_refresh_token',
      'r',
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: 'none' }),
    );
  });

  it('passes the refresh cookie and CSRF header to the session service and rotates the cookie', async () => {
    authService.refreshTokens.mockResolvedValue({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      expiresIn: 900,
      csrfToken: 'new-csrf',
    });

    const result = await controller.refresh(
      {
        headers: {
          cookie: 'other=value; epc_refresh_token=old-refresh',
          'x-csrf-token': 'old-csrf',
          'user-agent': 'jest',
        },
        ip: '127.0.0.1',
      } as any,
      response,
    );

    expect(authService.refreshTokens).toHaveBeenCalledWith(
      'old-refresh',
      'old-csrf',
      expect.objectContaining({ userAgent: 'jest', ipAddress: '127.0.0.1' }),
    );
    expect(response.cookie).toHaveBeenCalledWith(
      'epc_refresh_token',
      'new-refresh',
      expect.objectContaining({ httpOnly: true }),
    );
    expect(result).toEqual({
      accessToken: 'new-access',
      expiresIn: 900,
      csrfToken: 'new-csrf',
    });
  });

  it('rejects refresh when the refresh cookie is absent', async () => {
    await expect(
      controller.refresh({ headers: {}, ip: '127.0.0.1' } as any, response),
    ).rejects.toThrow('Session expired');
    expect(authService.refreshTokens).not.toHaveBeenCalled();
  });

  it('passes the refresh token and CSRF header to logout and clears the refresh cookie', async () => {
    authService.revokeSession.mockResolvedValue(undefined);

    const result = await controller.logout(
      {
        headers: {
          cookie: 'epc_refresh_token=refresh-to-revoke',
          'x-csrf-token': 'csrf-for-refresh',
        },
      } as any,
      response,
    );

    expect(authService.revokeSession).toHaveBeenCalledWith(
      'refresh-to-revoke',
      'csrf-for-refresh',
    );
    expect(response.clearCookie).toHaveBeenCalledWith(
      'epc_refresh_token',
      expect.objectContaining({ httpOnly: true, path: '/api/v1/auth' }),
    );
    expect(result).toEqual({ success: true, message: 'Logged out successfully' });
  });

  it('does not clear the cookie when logout CSRF validation fails', async () => {
    authService.revokeSession.mockRejectedValue(new Error('CSRF validation failed'));

    await expect(
      controller.logout(
        {
          headers: {
            cookie: 'epc_refresh_token=refresh-to-revoke',
            'x-csrf-token': 'wrong-csrf',
          },
        } as any,
        response,
      ),
    ).rejects.toThrow('CSRF validation failed');

    expect(response.clearCookie).not.toHaveBeenCalled();
  });
});
