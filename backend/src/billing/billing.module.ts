import { Module } from '@nestjs/common';
import {
  InvoicesController,
  MeterReadingsController,
  PaymentApprovalPolicyController,
  PaymentsController,
} from './billing.controller';
import { InvoicesService } from './invoices.service';
import { MetersService } from './meters.service';
import { PaymentApprovalService } from './payment-approval.service';

/** Tagihan & pembayaran (Sprint 4). */
@Module({
  controllers: [
    InvoicesController,
    PaymentsController,
    MeterReadingsController,
    PaymentApprovalPolicyController,
  ],
  providers: [InvoicesService, MetersService, PaymentApprovalService],
  exports: [InvoicesService, PaymentApprovalService],
})
export class BillingModule {}
