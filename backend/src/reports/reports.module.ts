import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { InspectionsModule } from '../inspections/inspections.module';
import { TenantsModule } from '../tenants/tenants.module';
import { DashboardService } from './dashboard.service';
import {
  DashboardController,
  ReportsController,
  SearchController,
} from './reports.controller';
import { ReportsService } from './reports.service';
import { SearchService } from './search.service';

/** Dashboard, laporan & ekspor, pencarian global (Sprint 6). */
@Module({
  imports: [InspectionsModule, TenantsModule, BillingModule],
  controllers: [ReportsController, DashboardController, SearchController],
  providers: [ReportsService, DashboardService, SearchService],
  exports: [ReportsService],
})
export class ReportsModule {}
