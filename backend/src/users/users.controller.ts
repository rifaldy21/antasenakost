import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser, RequirePerm } from '../auth/decorators';
import {
  CeilingDto,
  CreateUserDto,
  SetAssignmentsDto,
  SetUserPasswordDto,
  UpdateUserDto,
} from './users.dto';
import { CreateRoleDto, UpdateRoleDto } from './roles.dto';
import { RolesService } from './roles.service';
import { UsersService } from './users.service';

@ApiTags('users')
@Controller('users')
@RequirePerm('users.manage')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Post()
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateUserDto,
    @Req() req: Request,
  ) {
    return this.users.create(actor, dto, req.ip);
  }

  @Patch(':id')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @Req() req: Request,
  ) {
    return this.users.update(actor, id, dto, req.ip);
  }

  /** Super Admin mengisi password baru secara langsung. */
  @Put(':id/password')
  setPassword(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetUserPasswordDto,
    @Req() req: Request,
  ) {
    return this.users.setPassword(actor, id, dto.password, req.ip);
  }

  /** Kirim ulang undangan (belum aktivasi) atau tautan reset password lewat email. */
  @Post(':id/password-link')
  @HttpCode(200)
  passwordLink(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    return this.users.resendPasswordLink(actor, id, req.ip);
  }

  @Put(':id/assignments')
  setAssignments(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetAssignmentsDto,
    @Req() req: Request,
  ) {
    return this.users.setAssignments(actor, id, dto, req.ip);
  }
}

/** Akun portal penghuni: Super Admin bisa melihat dan mengganti password secara manual. */
@ApiTags('users')
@Controller('tenant-accounts')
@RequirePerm('users.manage')
export class TenantAccountsController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list() {
    return this.users.listTenantAccounts();
  }

  @Put(':id/password')
  setPassword(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetUserPasswordDto,
    @Req() req: Request,
  ) {
    return this.users.setTenantPassword(actor, id, dto.password, req.ip);
  }
}

/** Batas izin peran Staff (S1-05). Kini sama dengan izin peran bawaan Staff. */
@ApiTags('users')
@Controller('roles/staff/ceiling')
@RequirePerm('users.manage')
export class StaffCeilingController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  get() {
    return this.roles.staffCeiling();
  }

  @Put()
  set(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CeilingDto,
    @Req() req: Request,
  ) {
    return this.roles.setStaffCeiling(actor, dto.permissions, req.ip);
  }
}

/** Peran & hak akses: peran bawaan dan peran kustom buatan Super Admin. */
@ApiTags('users')
@Controller('roles')
@RequirePerm('users.manage')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  list() {
    return this.roles.list();
  }

  @Post()
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateRoleDto,
    @Req() req: Request,
  ) {
    return this.roles.create(actor, dto, req.ip);
  }

  @Patch(':id')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @Req() req: Request,
  ) {
    return this.roles.update(actor, id, dto, req.ip);
  }

  @Delete(':id')
  @HttpCode(200)
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    return this.roles.remove(actor, id, req.ip);
  }
}
