import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser, RequirePerm } from '../auth/decorators';
import {
  BlacklistDto,
  CheckNikQueryDto,
  CreateTenantDto,
  TenantDocumentParams,
  TenantQueryDto,
  UpdateTenantDto,
} from './tenants.dto';
import { TenantsService } from './tenants.service';
import { RequireView } from '../auth/view-access';

@ApiTags('tenants')
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get()
  @RequireView('tenants')
  list(@CurrentUser() user: AuthUser, @Query() q: TenantQueryDto) {
    return this.tenants.list(user, q);
  }

  /** Harus di atas `:id`. */
  @Get('check-nik')
  @RequireView('tenants')
  checkNik(@CurrentUser() user: AuthUser, @Query() q: CheckNikQueryDto) {
    return this.tenants.checkNik(user, q.nik);
  }

  @Get(':id')
  @RequireView('tenants')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.get(user, id);
  }

  /** S8-06: riwayat kontrak, kamar, pembayaran, keluhan, dan check-in/out (FR-M4-07). */
  @Get(':id/history')
  @RequireView('tenants')
  history(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tenants.history(user, id);
  }

  @Get(':id/documents/:kind')
  @RequireView('tenants')
  document(
    @CurrentUser() user: AuthUser,
    @Param() p: TenantDocumentParams,
    @Req() req: Request,
  ) {
    return this.tenants.documentUrl(user, p.id, p.kind, req.ip);
  }

  @Post()
  @RequirePerm('tenant.create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateTenantDto,
    @Req() req: Request,
  ) {
    return this.tenants.create(user, dto, req.ip);
  }

  @Patch(':id')
  @RequirePerm('tenant.create')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantDto,
    @Req() req: Request,
  ) {
    return this.tenants.update(user, id, dto, req.ip);
  }

  /** Buat password portal baru dan kirim ke email penghuni. */
  @Post(':id/portal-password')
  @HttpCode(200)
  @RequirePerm('tenant.create')
  sendPortalPassword(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    return this.tenants.sendPortalPassword(user, id, req.ip);
  }

  /** Owner/Super Admin: langsung. Staff (`tenant.blacklist.request`): diajukan ke Owner. */
  @Post(':id/blacklist')
  @HttpCode(200)
  blacklist(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BlacklistDto,
    @Req() req: Request,
  ) {
    return this.tenants.blacklist(user, id, dto, req.ip);
  }
}
