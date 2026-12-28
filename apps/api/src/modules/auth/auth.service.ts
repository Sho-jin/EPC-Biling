import {
  Injectable,
  UnauthorizedException,
  InternalServerErrorException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import * as argon2 from 'argon2';
import * as jwt from 'jsonwebtoken';
import { randomUUID, randomBytes, createHash, timingSafeEqual } from 'crypto';
import { UserRole } from '@epc-billflow/shared';

export interface TokenPayload {
  userId: string;
  email: string;
  companyId: string;
  role: UserRole | string;
  sid?: string;
  csrf?: string;
}
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  csrfToken: string;
}

@Injectable()
export class AuthService {
  private readonly accessTokenExpirySeconds = 15 * 60;
  private readonly refreshTokenExpirySeconds = 7 * 24 * 60 * 60;

  constructor(private readonly databaseService: DatabaseService) {}

  private get jwtSecret(): string {
    const value = process.env.JWT_SECRET;
    if (!value || value.length < 32) throw new InternalServerErrorException('JWT_SECRET must be configured with at least 32 characters.');
    return value;
  }

  private get refreshSecret(): string {
    const value = process.env.REFRESH_TOKEN_SECRET;
    if (!value || value.length < 32) throw new InternalServerErrorException('REFRESH_TOKEN_SECRET must be configured with at least 32 characters.');
    if (value === process.env.JWT_SECRET) throw new InternalServerErrorException('JWT_SECRET and REFRESH_TOKEN_SECRET must be different.');
    return value;
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id, memoryCost: 2 ** 16, timeCost: 3, parallelism: 1 });
  }

  async verifyPassword(hash: string, plain: string): Promise<boolean> {
    try { return await argon2.verify(hash, plain); } catch { return false; }
  }

  private hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private tokenPair(payload: TokenPayload, sessionId: string): AuthTokens {
    const csrfToken = randomBytes(32).toString('hex');
    const base = { ...payload, sid: sessionId };
    return {
      accessToken: jwt.sign(base, this.jwtSecret, { expiresIn: this.accessTokenExpirySeconds }),
      refreshToken: jwt.sign({ ...base, csrf: csrfToken }, this.refreshSecret, { expiresIn: this.refreshTokenExpirySeconds }),
      expiresIn: this.accessTokenExpirySeconds,
      csrfToken,
    };
  }

  // Kept for compatibility with callers that need a non-session token pair.
  // Authentication flows must use createSession()/rotateSession() below.
  generateTokens(payload: TokenPayload): AuthTokens {
    return this.tokenPair(payload, randomUUID());
  }

  verifyAccessToken(token: string): TokenPayload {
    try { return jwt.verify(token, this.jwtSecret) as TokenPayload; }
    catch { throw new UnauthorizedException('Invalid or expired access token'); }
  }

  private verifyRefreshToken(token: string): TokenPayload {
    try {
      const payload = jwt.verify(token, this.refreshSecret) as TokenPayload;
      if (!payload.sid) throw new Error('Missing session identifier');
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  private async createSession(payload: TokenPayload, userAgent?: string, ipAddress?: string): Promise<AuthTokens> {
    const sessionId = randomUUID();
    const tokens = this.tokenPair(payload, sessionId);
    const client = this.databaseService.getPool();
    await client.query(
      `INSERT INTO auth_sessions (id, user_id, refresh_token_hash, expires_at, user_agent, ip_address)
       VALUES ($1, $2, $3, NOW() + ($4 * INTERVAL '1 second'), $5, $6)`,
      [sessionId, payload.userId, this.hashRefreshToken(tokens.refreshToken),
       this.refreshTokenExpirySeconds, userAgent?.slice(0, 500) || null, ipAddress || null]
    );
    return tokens;
  }

  async login(
    emailOrMobile: string,
    plainPass: string,
    metadata?: { userAgent?: string; ipAddress?: string }
  ): Promise<{ tokens: AuthTokens; user: any }> {
    if (!emailOrMobile?.trim() || !plainPass) throw new UnauthorizedException('Invalid email/mobile or password');
    const client = this.databaseService.getPool();
    const query = `
      SELECT u.id, u.company_id, u.full_name, u.email, u.mobile, u.password_hash, u.is_active, r.name as role_name
      FROM users u JOIN roles r ON u.role_id = r.id
      WHERE (LOWER(u.email) = LOWER($1) OR u.mobile = $1) LIMIT 1
    `;
    const result = await client.query(query, [emailOrMobile.trim()]);
    const user = result.rows[0];
    if (!user || !user.is_active || !(await this.verifyPassword(user.password_hash, plainPass))) {
      throw new UnauthorizedException('Invalid email/mobile or password');
    }
    const payload: TokenPayload = { userId: user.id, email: user.email, companyId: user.company_id, role: user.role_name };
    const tokens = await this.createSession(payload, metadata?.userAgent, metadata?.ipAddress);
    return {
      tokens,
      user: { id: user.id, companyId: user.company_id, company_id: user.company_id, fullName: user.full_name, full_name: user.full_name, email: user.email, mobile: user.mobile, role: user.role_name, role_name: user.role_name },
    };
  }

  async refreshTokens(refreshToken: string, csrfToken: string, metadata?: { userAgent?: string; ipAddress?: string }): Promise<AuthTokens> {
    const payload = this.verifyRefreshToken(refreshToken);
    const expectedCsrf = Buffer.from(payload.csrf || '');
    const suppliedCsrf = Buffer.from(csrfToken || '');
    if (!expectedCsrf.length || expectedCsrf.length !== suppliedCsrf.length || !timingSafeEqual(expectedCsrf, suppliedCsrf)) {
      throw new UnauthorizedException('CSRF validation failed');
    }
    const tokenHash = this.hashRefreshToken(refreshToken);
    const outcome = await this.databaseService.withTransaction(async (client) => {
      const sessionResult = await client.query(
        `SELECT id, user_id, refresh_token_hash, expires_at, revoked_at
         FROM auth_sessions WHERE id = $1 FOR UPDATE`,
        [payload.sid]
      );
      const session = sessionResult.rows[0];
      if (!session || session.user_id !== payload.userId) {
        throw new UnauthorizedException('Session is invalid. Please sign in again.');
      }

      if (session.revoked_at || new Date(session.expires_at).getTime() <= Date.now()) {
        throw new UnauthorizedException('Session expired. Please sign in again.');
      }

      const stored = Buffer.from(session.refresh_token_hash, 'hex');
      const presented = Buffer.from(tokenHash, 'hex');
      if (stored.length !== presented.length || !timingSafeEqual(stored, presented)) {
        // A validly signed but already-rotated token was replayed: revoke this session.
        await client.query(
          `UPDATE auth_sessions SET revoked_at = NOW(), revoke_reason = 'REFRESH_TOKEN_REUSE'
           WHERE id = $1 AND revoked_at IS NULL`,
          [payload.sid]
        );
        return { error: 'Refresh token reuse detected. Please sign in again.' as const };
      }

      const userResult = await client.query(
        `SELECT u.id, u.company_id, u.email, u.is_active, r.name AS role_name
         FROM users u JOIN roles r ON u.role_id = r.id
         WHERE u.id = $1 LIMIT 1`,
        [payload.userId]
      );
      const user = userResult.rows[0];
      if (!user || !user.is_active) {
        await client.query(`UPDATE auth_sessions SET revoked_at = NOW(), revoke_reason = 'USER_INACTIVE' WHERE id = $1`, [payload.sid]);
        return { error: 'User account is no longer active' as const };
      }

      const tokens = this.tokenPair({
        userId: user.id, email: user.email, companyId: user.company_id, role: user.role_name,
      }, payload.sid!);
      await client.query(
        `UPDATE auth_sessions
         SET refresh_token_hash = $2,
             expires_at = NOW() + ($3 * INTERVAL '1 second'),
             last_used_at = NOW(),
             user_agent = COALESCE($4, user_agent),
             ip_address = COALESCE($5, ip_address)
         WHERE id = $1`,
        [payload.sid, this.hashRefreshToken(tokens.refreshToken), this.refreshTokenExpirySeconds,
         metadata?.userAgent?.slice(0, 500) || null, metadata?.ipAddress || null]
      );
      return { tokens };
    });
    if ('error' in outcome) throw new UnauthorizedException(outcome.error);
    return outcome.tokens;
  }



  async revokeSession(refreshToken?: string, csrfToken?: string): Promise<void> {
    if (!refreshToken) {
      throw new UnauthorizedException('No active refresh session was provided');
    }

    const payload = this.verifyRefreshToken(refreshToken);

    const expectedCsrf = Buffer.from(payload.csrf || '');
    const suppliedCsrf = Buffer.from(csrfToken || '');

    if (
      !expectedCsrf.length ||
      expectedCsrf.length !== suppliedCsrf.length ||
      !timingSafeEqual(expectedCsrf, suppliedCsrf)
    ) {
      throw new UnauthorizedException('CSRF validation failed');
    }

    const result = await this.databaseService.getPool().query(
      `UPDATE auth_sessions
       SET revoked_at = COALESCE(revoked_at, NOW()),
           revoke_reason = COALESCE(revoke_reason, 'LOGOUT')
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [payload.sid, payload.userId]
    );

    if (result.rowCount !== 1) {
      throw new UnauthorizedException(
        'The refresh session could not be found or revoked'
      );
    }
  }



  async validateUser(userId: string) {
    const client = this.databaseService.getPool();
    const query = `
      SELECT u.id, u.company_id, u.full_name, u.email, u.mobile, u.is_active, r.name as role_name
      FROM users u JOIN roles r ON u.role_id = r.id
      WHERE u.id = $1 AND u.is_active = TRUE LIMIT 1
    `;
    const result = await client.query(query, [userId]);
    return result.rows[0] || null;
  }
}
