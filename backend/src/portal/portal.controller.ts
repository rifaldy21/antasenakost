import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  CurrentTenant,
  ForAudience,
  type TenantPrincipal,
} from '../auth/decorators';
import { InvoicesService } from '../billing/invoices.service';
import { RenewContractDto } from '../contracts/contracts.dto';
import { ContractsService } from '../contracts/contracts.service';
import { PresignUploadResponse } from '../files/dto/presign.dto';
import { PortalPresignDto, PortalProofDto } from './portal.dto';
import {
  CreateTicketDto,
  RateTicketDto,
  ReopenTicketDto,
} from '../tickets/tickets.dto';
import { TicketsService } from '../tickets/tickets.service';
import { PortalService } from './portal.service';

const pdf = (res: Response, f: { buffer: Buffer; fileName: string }) => {
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${f.fileName}"`,
  });
  return new StreamableFile(f.buffer);
};

/** Portal penghuni (S7-03 – S7-05, S8-01, S8-03). Hanya untuk token penghuni (login OTP). */
@ApiTags('portal')
@ForAudience('tenant')
@Controller('portal')
export class PortalController {
  constructor(
    private readonly portal: PortalService,
    private readonly contracts: ContractsService,
    private readonly invoices: InvoicesService,
    private readonly tickets: TicketsService,
  ) {}

  @Get('me')
  me(@CurrentTenant() t: TenantPrincipal) {
    return this.portal.me(t);
  }

  @Get('contract')
  contract(@CurrentTenant() t: TenantPrincipal) {
    return this.portal.contract(t);
  }

  @Get('contract/pdf')
  async contractPdf(
    @CurrentTenant() t: TenantPrincipal,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const id = await this.portal.contractId(t);
    return pdf(res, await this.contracts.pdfForTenant(t, id, req.ip));
  }

  @Post('contract/renewal')
  @HttpCode(200)
  async renewal(
    @CurrentTenant() t: TenantPrincipal,
    @Body() dto: RenewContractDto,
    @Req() req: Request,
  ) {
    const id = await this.portal.contractId(t);
    await this.contracts.requestRenewal(t, id, dto, req.ip);
    return this.portal.contract(t);
  }

  @Get('invoices')
  invoiceList(@CurrentTenant() t: TenantPrincipal) {
    return this.portal.invoices(t);
  }

  @Get('invoices/:id/receipt')
  async receipt(
    @CurrentTenant() t: TenantPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return pdf(res, await this.invoices.receiptForTenant(t, id));
  }

  @Post('invoices/:id/proof')
  @HttpCode(200)
  async proof(
    @CurrentTenant() t: TenantPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PortalProofDto,
    @Req() req: Request,
  ) {
    await this.invoices.tenantProof(t, id, dto.proofFileId, req.ip, dto.method);
    return this.portal.invoices(t);
  }

  /** Gambar QRIS merchant properti penghuni (untuk ditampilkan & diunduh). */
  @Get('qris')
  async qris(
    @CurrentTenant() t: TenantPrincipal,
    @Res({ passthrough: true }) res: Response,
  ) {
    const f = await this.portal.qris(t);
    res.set({
      'Content-Type': f.contentType,
      'Content-Disposition': `inline; filename="${f.fileName}"`,
      'Cache-Control': 'private, max-age=300',
    });
    return new StreamableFile(f.bytes);
  }

  // ─── Laporan kerusakan (S8-01, S8-03) ───

  @Get('tickets')
  ticketList(@CurrentTenant() t: TenantPrincipal) {
    return this.tickets.listForTenant(t);
  }

  @Post('tickets')
  createTicket(
    @CurrentTenant() t: TenantPrincipal,
    @Body() dto: CreateTicketDto,
    @Req() req: Request,
  ) {
    return this.tickets.createForTenant(t, dto, req.ip);
  }

  @Get('tickets/:id')
  ticket(
    @CurrentTenant() t: TenantPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tickets.tenantTicket(t, id);
  }

  /** Nilai 1–5 menutup laporan yang sudah Selesai. */
  @Post('tickets/:id/rating')
  @HttpCode(200)
  rate(
    @CurrentTenant() t: TenantPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RateTicketDto,
    @Req() req: Request,
  ) {
    return this.tickets.rate(t, id, dto, req.ip);
  }

  /** "Masih bermasalah": laporan Selesai kembali Diproses. */
  @Post('tickets/:id/reopen')
  @HttpCode(200)
  reopen(
    @CurrentTenant() t: TenantPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReopenTicketDto,
    @Req() req: Request,
  ) {
    return this.tickets.reopen(t, id, dto, req.ip);
  }

  @Get('tickets/:id/attachments/:fileId/url')
  ticketAttachment(
    @CurrentTenant() t: TenantPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ) {
    return this.tickets.attachmentUrlForTenant(t, id, fileId);
  }

  @Post('files/presign')
  @ApiCreatedResponse({ type: PresignUploadResponse })
  presign(@Body() dto: PortalPresignDto) {
    return this.portal.presign(dto);
  }

  @Post('files/:id/confirm')
  @HttpCode(200)
  confirm(@Param('id', ParseUUIDPipe) id: string) {
    return this.portal.confirm(id);
  }
}
