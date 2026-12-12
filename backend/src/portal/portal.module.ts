import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { ContractsModule } from '../contracts/contracts.module';
import { FilesModule } from '../files/files.module';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';

@Module({
  imports: [BillingModule, ContractsModule, FilesModule],
  controllers: [PortalController],
  providers: [PortalService],
})
export class PortalModule {}
