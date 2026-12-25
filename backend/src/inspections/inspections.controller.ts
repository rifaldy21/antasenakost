import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser, RequirePerm } from '../auth/decorators';
import {
  CheckinDto,
  CheckoutDto,
  CheckoutPreviewDto,
  RefundPaidDto,
  TodayQueryDto,
} from './inspections.dto';
import { InspectionsService } from './inspections.service';
import { RequireView } from '../auth/view-access';

@ApiTags('inspections')
@Controller('inspections')
export class InspectionsController {
  constructor(private readonly inspections: InspectionsService) {}

  /** S5-01: jadwal check-in & check-out (terlambat, hari ini, N hari ke depan). */
  @Get('today')
  @RequireView('inspections')
  today(@CurrentUser() user: AuthUser, @Query() q: TodayQueryDto) {
    return this.inspections.today(user, q.property, q.days);
  }

  /** S5-03: berita acara PDF. */
  @Get(':id/pdf')
  @RequireView('contracts')
  @ApiProduces('application/pdf')
  async pdf(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { buffer, fileName } = await this.inspections.inspectionPdfFile(
      user,
      id,
    );
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName}"`,
      length: buffer.length,
    });
  }
}

@ApiTags('inspections')
@Controller('contracts')
export class ContractInspectionsController {
  constructor(private readonly inspections: InspectionsService) {}

  /** Syarat check-in & template checklist. */
  @Get(':id/checkin')
  @RequireView('inspections')
  checkinForm(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.inspections.checkinForm(user, id);
  }

  @Post(':id/checkin')
  @HttpCode(200)
  @RequirePerm('checkin')
  checkin(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckinDto,
    @Req() req: Request,
  ) {
    return this.inspections.checkin(user, id, dto, req.ip);
  }

  /** Template inspeksi (kondisi saat check-in), tunggakan, dan status penyelesaian deposit. */
  @Get(':id/checkout')
  @RequireView('inspections')
  checkoutForm(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.inspections.checkoutForm(user, id);
  }

  @Post(':id/checkout/preview')
  @HttpCode(200)
  @RequirePerm('checkin')
  preview(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckoutPreviewDto,
  ) {
    return this.inspections.checkoutPreview(user, id, dto);
  }

  @Post(':id/checkout')
  @HttpCode(200)
  @RequirePerm('checkin')
  checkout(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckoutDto,
    @Req() req: Request,
  ) {
    return this.inspections.checkout(user, id, dto, req.ip);
  }

  /** Refund deposit sudah dibayarkan ke tenant. */
  @Post(':id/refund-paid')
  @HttpCode(200)
  @RequirePerm('payment.verify')
  refundPaid(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RefundPaidDto,
    @Req() req: Request,
  ) {
    return this.inspections.refundPaid(user, id, dto, req.ip);
  }
}
