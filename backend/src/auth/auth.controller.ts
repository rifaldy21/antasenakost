import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { AuthUser } from './auth-user';
import { LoginDto, SetPasswordDto } from './auth.dto';
import { AuthService, type Session } from './auth.service';
import {
  clearSessionCookies,
  REFRESH_COOKIE,
  setSessionCookies,
} from './cookies';
import { CurrentUser, Public } from './decorators';

/** Profil yang dikirim ke frontend (tanpa token). */
const profile = (u: AuthUser) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  label: u.label,
  isGlobal: u.isGlobal,
  properties: u.access.map((a) => ({
    id: a.propertyId,
    code: a.code,
    name: a.name,
    permissions: a.permissions,
  })),
});

const refreshCookie = (req: Request) =>
  (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private respond(res: Response, s: Session) {
    setSessionCookies(
      res,
      this.auth.cookieConfig,
      s.accessToken,
      s.refreshToken,
    );
    return profile(s.user);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      res,
      await this.auth.login(dto.email, dto.password, req.ip ?? 'unknown'),
    );
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      return this.respond(res, await this.auth.refresh(refreshCookie(req)));
    } catch (e) {
      clearSessionCookies(res, this.auth.cookieConfig);
      throw e;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(refreshCookie(req));
    clearSessionCookies(res, this.auth.cookieConfig);
  }

  @Public()
  @Post('password')
  @HttpCode(200)
  setPassword(@Body() dto: SetPasswordDto, @Req() req: Request) {
    return this.auth.setPassword(dto.token, dto.password, req.ip ?? 'unknown');
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return profile(user);
  }
}
