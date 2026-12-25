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
import { ApiProduces, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsISO8601, Matches } from 'class-validator';
import type { Request } from 'express';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser, RequirePerm } from '../auth/decorators';
import { CONTRACT_MONTHS } from './contract-rules';
import {
  CancelContractDto,
  ContractQueryDto,
  CreateContractDto,
  PayFeeDto,
  PreviewContractDto,
  RenewContractDto,
  SignedContractDto,
} from './contracts.dto';
import { ContractsService } from './contracts.service';
import { RequireView } from '../auth/view-access';

class AvailabilityQueryDto {
  @ApiProperty({ example: '2027-01-01' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal YYYY-MM-DD.' })
  @IsISO8601({ strict: true })
  start!: string;

  @ApiProperty({ enum: CONTRACT_MONTHS })
  @Type(() => Number)
  @IsIn(CONTRACT_MONTHS)
  months!: number;
}

@ApiTags('contracts')
@Controller('contracts')
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  /** Daftar kontrak; `?expiring=30` untuk panel kontrak akan habis (FR-M5-11). */
  @Get()
  @RequireView('contracts')
  list(@CurrentUser() user: AuthUser, @Query() q: ContractQueryDto) {
    return this.contracts.list(user, q);
  }

  /** Ringkasan langkah 3 wizard, tanpa menyimpan. */
  @Post('preview')
  @HttpCode(200)
  @RequirePerm('booking.create')
  preview(@CurrentUser() user: AuthUser, @Body() dto: PreviewContractDto) {
    return this.contracts.preview(user, dto);
  }

  /** Buat booking: Hold, atau Menunggu Approval bila diskon di atas batas / NIK blacklist. */
  @Post()
  @RequirePerm('booking.create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateContractDto,
    @Req() req: Request,
  ) {
    return this.contracts.create(user, dto, req.ip);
  }

  @Get(':id')
  @RequireView('contracts')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.contracts.get(user, id);
  }

  @Get(':id/pdf')
  @RequireView('contracts')
  @ApiProduces('application/pdf')
  async pdf(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const { buffer, fileName } = await this.contracts.pdfFile(user, id, req.ip);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName}"`,
      length: buffer.length,
    });
  }

  @Get(':id/signed-file')
  @RequireView('contracts')
  signedFile(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.contracts.fileUrl(user, id, 'signed');
  }

  @Get(':id/fee-proof')
  @RequireView('contracts')
  feeProof(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.contracts.fileUrl(user, id, 'fee-proof');
  }

  @Post(':id/pay-fee')
  @HttpCode(200)
  @RequirePerm('booking.create')
  payFee(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PayFeeDto,
    @Req() req: Request,
  ) {
    return this.contracts.payFee(user, id, dto, req.ip);
  }

  @Post(':id/signed')
  @HttpCode(200)
  @RequirePerm('booking.create')
  signed(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SignedContractDto,
    @Req() req: Request,
  ) {
    return this.contracts.uploadSigned(user, id, dto, req.ip);
  }

  /** S5-06: ketentuan perpanjangan (harga berlaku, deposit dibawa, pilihan durasi). */
  @Get(':id/renewal')
  @RequirePerm('booking.create')
  renewal(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.contracts.renewalTerms(user, id);
  }

  /** Buat kontrak lanjutan (Menunggu TTD); setelah TTD diunggah menjadi Active. */
  @Post(':id/renew')
  @RequirePerm('booking.create')
  renew(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RenewContractDto,
    @Req() req: Request,
  ) {
    return this.contracts.renew(user, id, dto, req.ip);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePerm('booking.create')
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelContractDto,
    @Req() req: Request,
  ) {
    return this.contracts.cancel(user, id, dto, req.ip);
  }
}

@ApiTags('contracts')
@Controller('rooms')
export class RoomAvailabilityController {
  constructor(private readonly contracts: ContractsService) {}

  /** S3-04.1: kamar bisa dibooking untuk periode ini? */
  @Get(':id/availability')
  @RequireView('rooms')
  availability(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: AvailabilityQueryDto,
  ) {
    return this.contracts.availability(user, id, q.start, q.months);
  }
}
