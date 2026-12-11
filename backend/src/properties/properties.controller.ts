import { Controller, Get, Module } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user';
import { propertyScope } from '../auth/auth-user';
import { CurrentUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Daftar ringkas properti dalam cakupan pengguna (untuk filter & penugasan).
 * Versi lengkap dengan okupansi dibangun di S2-01.
 */
@ApiTags('properties')
@Controller('properties')
export class PropertiesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    const scope = propertyScope(user);
    return this.prisma.property.findMany({
      where: { isActive: true, ...(scope ? { id: { in: scope } } : {}) },
      select: { id: true, code: true, name: true, city: true },
      orderBy: { code: 'asc' },
    });
  }
}

@Module({ controllers: [PropertiesController] })
export class PropertiesModule {}
