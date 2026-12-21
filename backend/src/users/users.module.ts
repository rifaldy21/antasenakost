import { Module } from '@nestjs/common';
import {
  RolesController,
  StaffCeilingController,
  TenantAccountsController,
  UsersController,
} from './users.controller';
import { RolesService } from './roles.service';
import { UsersService } from './users.service';

@Module({
  controllers: [
    UsersController,
    TenantAccountsController,
    StaffCeilingController,
    RolesController,
  ],
  providers: [UsersService, RolesService],
  exports: [RolesService],
})
export class UsersModule {}
