import { Module } from '@nestjs/common';
import { StaffCeilingController, UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [UsersController, StaffCeilingController],
  providers: [UsersService],
})
export class UsersModule {}
