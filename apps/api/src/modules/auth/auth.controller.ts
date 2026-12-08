import { Controller, Post, Body, Get, UseGuards, Res, Req } from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { TokenPayload } from './auth.service';
import { Request, Response } from 'express';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  async login(
    @Body() body: { emailOrMobile: string; password: string },
    @Res({ passthrough: true }) response: Response
  ) {
    const result = await this.authService.login(body.emailOrMobile, body.password);
    
    // Set HttpOnly refresh cookie per Blueprint Section 5.1
    response.cookie('epc_refresh_token', result.tokens.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });

    return result;
  }

  @Post('refresh')
  async refresh(
    @Body() body: { refreshToken?: string },
    @Req() req: Request
  ) {
    let refreshToken = body?.refreshToken;
    if (!refreshToken && req?.headers?.cookie) {
      const match = req.headers.cookie.match(/(?:^|;\s*)epc_refresh_token=([^;]+)/);
      if (match) refreshToken = decodeURIComponent(match[1]);
    }
    if (!refreshToken) {
      throw new Error('Refresh token is required');
    }
    const newTokens = await this.authService.refreshTokens(refreshToken);
    return newTokens;
  }

  @Post('logout')
  async logout(@Res({ passthrough: true }) response: Response) {
    response.clearCookie('epc_refresh_token', { path: '/api/v1/auth' });
    return { success: true, message: 'Logged out successfully' };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getProfile(@CurrentUser() user: TokenPayload) {
    const userRecord = await this.authService.validateUser(user.userId);
    return {
      user: userRecord,
    };
  }
}
