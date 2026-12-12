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
import { PortalService } from './portal.service';

const pdf = (res: Response, f: { buffer: Buffer; fileName: string }) => {
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${f.fileName}"`,
  });
  return new StreamableFile(f.buffer);
};

/** Portal penghuni (S7-03 – S7-05). Hanya untuk token penghuni (login OTP). */
@ApiTags('portal')
@ForAudience('tenant')
@Controller('portal')
export class PortalController {
  constructor(
    private readonly portal: PortalService,
    private readonly contracts: ContractsService,
    private readonly invoices: InvoicesService,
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
    await this.invoices.tenantProof(t, id, dto.proofFileId, req.ip);
    return this.portal.invoices(t);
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
