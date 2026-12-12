import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { ContractsModule } from '../contracts/contracts.module';
import { RoomsModule } from '../rooms/rooms.module';
import {
  ContractInspectionsController,
  InspectionsController,
} from './inspections.controller';
import { InspectionsService } from './inspections.service';

/** Check-in / check-out & penyelesaian deposit (Sprint 5). */
@Module({
  imports: [BillingModule, ContractsModule, RoomsModule],
  controllers: [InspectionsController, ContractInspectionsController],
  providers: [InspectionsService],
  exports: [InspectionsService],
})
export class InspectionsModule {}
