import { createHash } from 'crypto';
import { AuthService, TokenPayload } from './auth.service';
import { DatabaseService } from '../../database/database.service';

describe('AuthService session security', () => {
  let service: AuthService;
  let db: any;
  let txClient: any;
  const payload: TokenPayload = {
    userId: 'user-1',
    email: 'user@example.com',
    companyId: 'company-1',
    role: 'COMPANY_ADMIN',
  };

  const hash = (token: string) => createHash('sha256').update(token).digest('hex');

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-access-secret-at-least-32-characters-long';
    process.env.REFRESH_TOKEN_SECRET = 'test-refresh-secret-at-least-32-characters-long';
    txClient = { query: jest.fn() };
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    db = {
      getPool: jest.fn(() => pool),
      withTransaction: jest.fn(async (callback: (client: any) => Promise<any>) => callback(txClient)),
      __pool: pool,
    };
    service = new AuthService(db as DatabaseService);
  });

  function makeToken() {
    const tokens = service.generateTokens(payload);
    // Decode the JWT payload directly; the repository's jsonwebtoken typings
    // expose verify/sign but do not declare the optional decode helper.
    const payloadPart = tokens.refreshToken.split('.')[1];
    const decoded = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    return { ...tokens, sessionId: decoded.sid };
  }

  it('rejects refresh when CSRF token is missing or incorrect before database access', async () => {
    const tokens = makeToken();
    await expect(service.refreshTokens(tokens.refreshToken, '')).rejects.toThrow('CSRF validation failed');
    await expect(service.refreshTokens(tokens.refreshToken, 'wrong-csrf-token')).rejects.toThrow('CSRF validation failed');
    expect(db.withTransaction).not.toHaveBeenCalled();
  });

  it('rotates a valid refresh token and stores only the new token hash', async () => {
    const old = makeToken();
    txClient.query
      .mockResolvedValueOnce({ rows: [{
        id: old.sessionId, user_id: payload.userId, refresh_token_hash: hash(old.refreshToken),
        expires_at: new Date(Date.now() + 60_000), revoked_at: null,
      }] })
      .mockResolvedValueOnce({ rows: [{
        id: payload.userId, company_id: payload.companyId, email: payload.email,
        is_active: true, role_name: payload.role,
      }] })
      .mockResolvedValueOnce({ rows: [] });

    const rotated = await service.refreshTokens(old.refreshToken, old.csrfToken);
    expect(rotated.refreshToken).not.toBe(old.refreshToken);
    expect(rotated.accessToken).toBeTruthy();
    expect(rotated.csrfToken).not.toBe(old.csrfToken);
    expect(txClient.query).toHaveBeenCalledTimes(3);
    expect(txClient.query.mock.calls[2][1][1]).toBe(hash(rotated.refreshToken));
  });

  it('revokes the session when a previously rotated refresh token is replayed', async () => {
    const old = makeToken();
    txClient.query
      .mockResolvedValueOnce({ rows: [{
        id: old.sessionId, user_id: payload.userId, refresh_token_hash: hash('newer-token-hash-does-not-match'),
        expires_at: new Date(Date.now() + 60_000), revoked_at: null,
      }] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(service.refreshTokens(old.refreshToken, old.csrfToken))
      .rejects.toThrow('Refresh token reuse detected');
    expect(txClient.query).toHaveBeenCalledTimes(2);
    expect(txClient.query.mock.calls[1][0]).toContain("revoke_reason = 'REFRESH_TOKEN_REUSE'");
  });

  it('rejects an already revoked session', async () => {
    const tokens = makeToken();
    txClient.query.mockResolvedValueOnce({ rows: [{
      id: tokens.sessionId, user_id: payload.userId, refresh_token_hash: hash(tokens.refreshToken),
      expires_at: new Date(Date.now() + 60_000), revoked_at: new Date(),
    }] });
    await expect(service.refreshTokens(tokens.refreshToken, tokens.csrfToken))
      .rejects.toThrow('Session expired');
    expect(txClient.query).toHaveBeenCalledTimes(1);
  });

  it('rejects an expired session', async () => {
    const tokens = makeToken();
    txClient.query.mockResolvedValueOnce({ rows: [{
      id: tokens.sessionId, user_id: payload.userId, refresh_token_hash: hash(tokens.refreshToken),
      expires_at: new Date(Date.now() - 60_000), revoked_at: null,
    }] });
    await expect(service.refreshTokens(tokens.refreshToken, tokens.csrfToken))
      .rejects.toThrow('Session expired');
  });

  it('revokes a session if its user has been deactivated', async () => {
    const tokens = makeToken();
    txClient.query
      .mockResolvedValueOnce({ rows: [{
        id: tokens.sessionId, user_id: payload.userId, refresh_token_hash: hash(tokens.refreshToken),
        expires_at: new Date(Date.now() + 60_000), revoked_at: null,
      }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(service.refreshTokens(tokens.refreshToken, tokens.csrfToken))
      .rejects.toThrow('User account is no longer active');
    expect(txClient.query.mock.calls[2][0]).toContain("revoke_reason = 'USER_INACTIVE'");
  });

  it('revokes the server-side session on logout', async () => {
    const tokens = makeToken();
    await service.revokeSession(tokens.refreshToken, tokens.csrfToken);
    const pool = db.__pool;
    expect(pool.query).toHaveBeenCalledTimes(1);
    expect(pool.query.mock.calls[0][0]).toContain("revoke_reason = COALESCE(revoke_reason, 'LOGOUT')");
    expect(pool.query.mock.calls[0][1]).toEqual([tokens.sessionId, payload.userId]);
  });

  it('rejects logout with an invalid CSRF token and does not revoke the session', async () => {
    const tokens = makeToken();
    await expect(service.revokeSession(tokens.refreshToken, 'incorrect'))
      .rejects.toThrow('CSRF validation failed');
    expect(db.getPool().query).not.toHaveBeenCalled();
  });
});
