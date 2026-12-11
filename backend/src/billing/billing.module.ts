import { Module } from '@nestjs/common';
import {
  InvoicesController,
  MeterReadingsController,
  PaymentsController,
} from './billing.controller';
import { InvoicesService } from './invoices.service';
import { MetersService } from './meters.service';

/** Tagihan & pembayaran (Sprint 4). */
@Module({
  controllers: [
    InvoicesController,
    PaymentsController,
    MeterReadingsController,
  ],
  providers: [InvoicesService, MetersService],
  exports: [InvoicesService],
})
export class BillingModule {}
