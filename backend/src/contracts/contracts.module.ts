import { Module } from '@nestjs/common';
import { PropertiesModule } from '../properties/properties.module';
import { RoomsModule } from '../rooms/rooms.module';
import { TenantsModule } from '../tenants/tenants.module';
import {
  ContractsController,
  RoomAvailabilityController,
} from './contracts.controller';
import { ContractsService } from './contracts.service';

@Module({
  imports: [PropertiesModule, RoomsModule, TenantsModule],
  controllers: [ContractsController, RoomAvailabilityController],
  providers: [ContractsService],
  exports: [ContractsService],
})
export class ContractsModule {}
