import {
  Controller, Post, Body, Get, UseGuards, Res, Req, UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { TokenPayload } from './auth.service';
import { Request, Response } from 'express';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}
  private cookieOptions() {
    const production = process.env.NODE_ENV === 'production';
    return {
      httpOnly: true, secure: production,
      sameSite: production ? 'none' as const : 'lax' as const,
      maxAge: 7 * 24 * 60 * 60 * 1000, path: '/api/v1/auth',
    };
  }
  private cookieValue(req: Request, name: string): string | undefined {
    const match = req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
    return match ? decodeURIComponent(match[1]) : undefined;
  }

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(@Body() body: { emailOrMobile: string; password: string }, @Req() req: Request, @Res({ passthrough: true }) response: Response) {
    const result = await this.authService.login(body?.emailOrMobile, body?.password, {
      userAgent: req.headers['user-agent'], ipAddress: req.ip,
    });
    response.cookie('epc_refresh_token', result.tokens.refreshToken, this.cookieOptions());
    return {
      tokens: { accessToken: result.tokens.accessToken, expiresIn: result.tokens.expiresIn },
      csrfToken: result.tokens.csrfToken, user: result.user,
    };
  }

  @Post('refresh')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) response: Response) {
    const refreshToken = this.cookieValue(req, 'epc_refresh_token');
    const csrfHeader = req.headers['x-csrf-token'];
    const csrfToken = Array.isArray(csrfHeader) ? csrfHeader[0] : csrfHeader;
    if (!refreshToken) throw new UnauthorizedException('Session expired. Please sign in again.');
    const tokens = await this.authService.refreshTokens(refreshToken, csrfToken || '', {
      userAgent: req.headers['user-agent'], ipAddress: req.ip,
    });
    response.cookie('epc_refresh_token', tokens.refreshToken, this.cookieOptions());
    return { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn, csrfToken: tokens.csrfToken };
  }

  @Post('logout')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async logout(@Req() req: Request, @Res({ passthrough: true }) response: Response) {
    const csrfHeader = req.headers['x-csrf-token'];
    const csrfToken = Array.isArray(csrfHeader) ? csrfHeader[0] : csrfHeader;
    await this.authService.revokeSession(this.cookieValue(req, 'epc_refresh_token'), csrfToken);
    const options = this.cookieOptions();
    delete (options as any).maxAge;
    response.clearCookie('epc_refresh_token', options);
    return { success: true, message: 'Logged out successfully' };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getProfile(@CurrentUser() user: TokenPayload) {
    const userRecord = await this.authService.validateUser(user.userId);
    if (!userRecord) throw new UnauthorizedException('User account is no longer active');
    return { user: userRecord };
  }
}
