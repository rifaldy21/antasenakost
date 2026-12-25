import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser, RequirePerm } from '../auth/decorators';
import {
  AmountReasonDto,
  CreatePaymentDto,
  InvoiceCountQueryDto,
  InvoiceQueryDto,
  MeterReadingDto,
  MeterSheetQueryDto,
  PaymentApprovalPolicyDto,
  PropertyQueryDto,
  ReasonDto,
} from './billing.dto';
import { InvoicesService } from './invoices.service';
import { MetersService } from './meters.service';
import { PaymentApprovalService } from './payment-approval.service';
import { RequireView } from '../auth/view-access';

@ApiTags('billing')
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  /** Daftar invoice (FR-M7-04), filter `?status=UNPAID,OVERDUE&period=2612&q=`. */
  @Get()
  @RequireView('billing')
  list(@CurrentUser() user: AuthUser, @Query() q: InvoiceQueryDto) {
    return this.invoices.list(user, q);
  }

  /** Jumlah per tab status. */
  @Get('counts')
  @RequireView('billing')
  counts(@CurrentUser() user: AuthUser, @Query() q: InvoiceCountQueryDto) {
    return this.invoices.counts(user, q);
  }

  /** FR-M7-14: jadwal terbit invoice berikutnya. */
  @Get('schedule')
  @RequireView('billing')
  schedule(@CurrentUser() user: AuthUser, @Query() q: PropertyQueryDto) {
    return this.invoices.schedule(user, q.property);
  }

  @Get(':id')
  @RequireView('billing')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.get(user, id);
  }

  /** S4-06: kuitansi PDF untuk invoice Paid. */
  @Get(':id/receipt')
  @RequireView('billing')
  @ApiProduces('application/pdf')
  async receipt(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { buffer, fileName } = await this.invoices.receiptFile(user, id);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName}"`,
      length: buffer.length,
    });
  }

  /** Bukti transfer atas nama tenant (→ Pending) atau pembayaran tunai (→ Paid). */
  @Post(':id/payments')
  @RequirePerm('payment.verify')
  pay(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePaymentDto,
    @Req() req: Request,
  ) {
    return this.invoices.createPayment(user, id, dto, req.ip);
  }

  /** Super Admin membatalkan langsung; staff mengajukan ke Owner. */
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: Request,
  ) {
    return this.invoices.cancel(user, id, dto, req.ip);
  }

  @Post(':id/waive-late-fee')
  @HttpCode(200)
  waive(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AmountReasonDto,
    @Req() req: Request,
  ) {
    return this.invoices.waiveLateFee(user, id, dto, req.ip);
  }

  @Post(':id/discount')
  @HttpCode(200)
  discount(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AmountReasonDto,
    @Req() req: Request,
  ) {
    return this.invoices.discount(user, id, dto, req.ip);
  }

  /** S4-08: koreksi invoice Paid. */
  @Post(':id/credit-notes')
  @RequirePerm('payment.cancel')
  creditNote(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AmountReasonDto,
    @Req() req: Request,
  ) {
    return this.invoices.createCreditNote(user, id, dto, req.ip);
  }
}

@ApiTags('billing')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly invoices: InvoicesService) {}

  /** URL sementara foto/PDF bukti transfer. */
  @Get(':id/proof')
  @RequireView('billing')
  proof(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.proofUrl(user, id);
  }

  /**
   * Setujui satu tingkat persetujuan. Siapa yang boleh ditentukan kebijakan tingkat
   * (mis. Owner di tingkat 2), jadi tidak dijaga izin `payment.verify` di sini.
   */
  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    return this.invoices.approvePayment(user, id, req.ip);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: Request,
  ) {
    return this.invoices.rejectPayment(user, id, dto, req.ip);
  }
}

@ApiTags('billing')
@Controller('meter-readings')
export class MeterReadingsController {
  constructor(private readonly meters: MetersService) {}

  /** S4-02: lembar input meter per properti & periode, termasuk kamar yang belum dicatat. */
  @Get('sheet')
  @RequireView('billing')
  sheet(@CurrentUser() user: AuthUser, @Query() q: MeterSheetQueryDto) {
    return this.meters.sheet(user, q.property, q.period);
  }

  @Post()
  @HttpCode(200)
  @RequirePerm('payment.verify')
  record(
    @CurrentUser() user: AuthUser,
    @Body() dto: MeterReadingDto,
    @Req() req: Request,
  ) {
    return this.meters.record(user, dto, req.ip);
  }
}

/** Tingkat persetujuan pembayaran (diatur Super Admin di Pengguna & Akses). */
@ApiTags('billing')
@Controller('payment-approval-policy')
@RequirePerm('users.manage')
export class PaymentApprovalPolicyController {
  constructor(private readonly approval: PaymentApprovalService) {}

  @Get()
  get() {
    return this.approval.presentPolicy();
  }

  @Put()
  set(
    @CurrentUser() actor: AuthUser,
    @Body() dto: PaymentApprovalPolicyDto,
    @Req() req: Request,
  ) {
    return this.approval.setPolicy(actor, dto, req.ip);
  }
}
