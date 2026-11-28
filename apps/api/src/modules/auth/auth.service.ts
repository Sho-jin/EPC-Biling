import { Injectable, UnauthorizedException, BadRequestException, Logger } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import * as argon2 from 'argon2';
import * as jwt from 'jsonwebtoken';
import { UserRole } from '@epc-billflow/shared';

export interface TokenPayload {
  userId: string;
  email: string;
  companyId: string;
  role: UserRole | string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly jwtSecret = process.env.JWT_SECRET || 'epc_jwt_super_secret_signing_key_2026';
  private readonly refreshSecret = process.env.REFRESH_TOKEN_SECRET || 'epc_refresh_token_secret_key_2026';
  private readonly accessTokenExpirySeconds = 15 * 60; // 15 minutes
  private readonly refreshTokenExpirySeconds = 7 * 24 * 60 * 60; // 7 days

  constructor(private readonly databaseService: DatabaseService) {}

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 2 ** 16, // 64 MB
      timeCost: 3,
      parallelism: 1,
    });
  }

  async verifyPassword(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }

  generateTokens(payload: TokenPayload): AuthTokens {
    const accessToken = jwt.sign(payload, this.jwtSecret, {
      expiresIn: this.accessTokenExpirySeconds,
    });

    const refreshToken = jwt.sign(payload, this.refreshSecret, {
      expiresIn: this.refreshTokenExpirySeconds,
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: this.accessTokenExpirySeconds,
    };
  }

  verifyAccessToken(token: string): TokenPayload {
    try {
      return jwt.verify(token, this.jwtSecret) as TokenPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  verifyRefreshToken(token: string): TokenPayload {
    try {
      return jwt.verify(token, this.refreshSecret) as TokenPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  async login(emailOrMobile: string, plainPass: string): Promise<{ tokens: AuthTokens; user: any }> {
    const client = this.databaseService.getPool();
    const query = `
      SELECT u.id, u.company_id, u.full_name, u.email, u.mobile, u.password_hash, u.is_active, r.name as role_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE (u.email = $1 OR u.mobile = $1)
      LIMIT 1
    `;
    const res = await client.query(query, [emailOrMobile]);
    const user = res.rows[0];

    if (!user) {
      throw new UnauthorizedException('Invalid email/mobile or password');
    }

    if (!user.is_active) {
      throw new UnauthorizedException('User account is deactivated');
    }

    const isValid = await this.verifyPassword(user.password_hash, plainPass);
    if (!isValid) {
      throw new UnauthorizedException('Invalid email/mobile or password');
    }

    const payload: TokenPayload = {
      userId: user.id,
      email: user.email,
      companyId: user.company_id,
      role: user.role_name,
    };

    const tokens = this.generateTokens(payload);

    return {
      tokens,
      user: {
        id: user.id,
        companyId: user.company_id,
        fullName: user.full_name,
        email: user.email,
        mobile: user.mobile,
        role: user.role_name,
      },
    };
  }

  async refreshTokens(refreshToken: string): Promise<AuthTokens> {
    const payload = this.verifyRefreshToken(refreshToken);
    const newPayload: TokenPayload = {
      userId: payload.userId,
      email: payload.email,
      companyId: payload.companyId,
      role: payload.role,
    };
    return this.generateTokens(newPayload);
  }

  async validateUser(userId: string) {
    const client = this.databaseService.getPool();
    const query = `
      SELECT u.id, u.company_id, u.full_name, u.email, u.mobile, u.is_active, r.name as role_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE u.id = $1 AND u.is_active = TRUE
      LIMIT 1
    `;
    const res = await client.query(query, [userId]);
    return res.rows[0] || null;
  }
}
