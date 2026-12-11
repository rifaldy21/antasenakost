import {
  Body,
  Controller,
  Get,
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
  CreatePropertyDto,
  PropertySettingsDto,
  UpdatePropertyDto,
} from './properties.dto';
import { PropertiesService } from './properties.service';

@ApiTags('properties')
@Controller('properties')
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  /** Properti dalam cakupan pengguna, dengan okupansi (S2-01). */
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.properties.list(user);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.properties.get(user, id);
  }

  @Post()
  @RequirePerm('property.manage')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePropertyDto,
    @Req() req: Request,
  ) {
    return this.properties.create(user, dto, req.ip);
  }

  @Patch(':id')
  @RequirePerm('property.manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePropertyDto,
    @Req() req: Request,
  ) {
    return this.properties.update(user, id, dto, req.ip);
  }

  @Get(':id/settings')
  settings(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.properties.getSettings(user, id);
  }

  @Put(':id/settings')
  @RequirePerm('property.manage')
  updateSettings(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PropertySettingsDto,
    @Req() req: Request,
  ) {
    return this.properties.updateSettings(user, id, dto, req.ip);
  }
}
