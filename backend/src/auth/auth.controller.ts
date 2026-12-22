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
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { AuthUser } from './auth-user';
import {
  ForgotPasswordDto,
  LoginDto,
  OtpRequestDto,
  OtpVerifyDto,
  SetPasswordDto,
  TenantLoginDto,
} from './auth.dto';
import { AuthService, type Session, type TenantSession } from './auth.service';
import {
  clearSessionCookies,
  REFRESH_COOKIE,
  setSessionCookies,
} from './cookies';
import {
  CurrentPrincipal,
  ForAudience,
  Public,
  type Principal,
  type TenantPrincipal,
} from './decorators';

/** Profil yang dikirim ke frontend (tanpa token). */
const profile = (u: AuthUser) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  roleId: u.roleId,
  roleName: u.roleName,
  label: u.label,
  isGlobal: u.isGlobal,
  properties: u.access.map((a) => ({
    id: a.propertyId,
    code: a.code,
    name: a.name,
    permissions: a.permissions,
  })),
});

/** Profil penghuni (portal). `role: 'TENANT'` membedakannya dari profil pengelola. */
const tenantProfile = (t: TenantPrincipal) => ({
  id: t.id,
  name: t.name,
  phone: t.phone,
  role: 'TENANT' as const,
  label: t.label,
});

/** Login, OTP & reset password: maks. 20 request/menit per IP (di atas penguncian per akun). */
const AUTH_THROTTLE = Throttle({ default: { limit: 20, ttl: 60_000 } });

const refreshCookie = (req: Request) =>
  (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private respond(res: Response, s: Session | TenantSession) {
    setSessionCookies(
      res,
      this.auth.cookieConfig,
      s.accessToken,
      s.refreshToken,
    );
    return 'tenant' in s ? tenantProfile(s.tenant) : profile(s.user);
  }

  /** Login portal penghuni dengan email + password (password awal dikirim lewat email). */
  @Public()
  @AUTH_THROTTLE
  @Post('tenant/login')
  @HttpCode(200)
  async tenantLogin(
    @Body() dto: TenantLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      res,
      await this.auth.tenantLogin(dto.email, dto.password, req.ip ?? 'unknown'),
    );
  }

  /** Lupa password (pengelola & penghuni): tautan reset dikirim ke email bila terdaftar. */
  @Public()
  @AUTH_THROTTLE
  @Post('password/forgot')
  @HttpCode(200)
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    return this.auth.forgotPassword(dto.email, req.ip ?? 'unknown');
  }

  /** S7-01: kirim kode OTP ke WhatsApp penghuni (tidak dipakai di UI saat ini). */
  @Public()
  @AUTH_THROTTLE
  @Post('otp/request')
  @HttpCode(200)
  requestOtp(@Body() dto: OtpRequestDto, @Req() req: Request) {
    return this.auth.requestOtp(dto.phone, req.ip ?? 'unknown');
  }

  @Public()
  @AUTH_THROTTLE
  @Post('otp/verify')
  @HttpCode(200)
  async verifyOtp(
    @Body() dto: OtpVerifyDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.verifyOtp(dto.phone, dto.code));
  }

  @Public()
  @AUTH_THROTTLE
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
  @AUTH_THROTTLE
  @Post('password')
  @HttpCode(200)
  setPassword(@Body() dto: SetPasswordDto, @Req() req: Request) {
    return this.auth.setPassword(dto.token, dto.password, req.ip ?? 'unknown');
  }

  @Get('me')
  @ForAudience('any')
  me(@CurrentPrincipal() p: Principal) {
    return p.kind === 'user' ? profile(p.user) : tenantProfile(p.tenant);
  }
}
