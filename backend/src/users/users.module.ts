import { Module } from '@nestjs/common';
import {
  StaffCeilingController,
  TenantAccountsController,
  UsersController,
} from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [
    UsersController,
    TenantAccountsController,
    StaffCeilingController,
  ],
  providers: [UsersService],
})
export class UsersModule {}
