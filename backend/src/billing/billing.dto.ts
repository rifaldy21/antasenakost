import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { InvoiceStatus, PaymentMethod } from '@prisma/client';
import { ListQueryDto } from '../common/http/pagination';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const PERIOD_RE = /^\d{2}(0[1-9]|1[0-2])$/;

export class InvoiceQueryDto extends ListQueryDto {
  @ApiPropertyOptional({
    description: 'Satu atau beberapa status, dipisah koma',
    example: 'UNPAID,OVERDUE',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',').filter(Boolean) : value,
  )
  @IsEnum(InvoiceStatus, { each: true })
  status?: InvoiceStatus[];

  @ApiPropertyOptional({ example: '2612', description: 'Periode YYMM' })
  @IsOptional()
  @Matches(PERIOD_RE, { message: 'Periode harus YYMM.' })
  period?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  contract?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  tenant?: string;
}

/** Hitungan per tab status (FR-M7-04): filter sama dengan daftar, tanpa status & halaman. */
export class InvoiceCountQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  property?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ example: '2612' })
  @IsOptional()
  @Matches(PERIOD_RE, { message: 'Periode harus YYMM.' })
  period?: string;
}

export class PropertyQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  property?: string;
}

export class CreatePaymentDto {
  @ApiProperty({
    enum: PaymentMethod,
    description: 'TRANSFER/QRIS: bukti diverifikasi dulu. CASH: langsung Paid.',
  })
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @ApiPropertyOptional({
    description: 'File purpose "payment_proof"; wajib untuk transfer',
  })
  @IsOptional()
  @IsUUID()
  proofFileId?: string;
}

export class ReasonDto {
  @ApiProperty({ example: 'Nominal transfer tidak sesuai tagihan.' })
  @Transform(trim)
  @IsString()
  @MinLength(5, { message: 'Alasan minimal 5 karakter.' })
  @MaxLength(500)
  reason!: string;
}

export class AmountReasonDto extends ReasonDto {
  @ApiProperty({ example: 250_000 })
  @IsInt()
  @Min(1, { message: 'Nominal harus lebih dari 0.' })
  amount!: number;

  @ApiPropertyOptional({
    description: 'Lampiran pendukung (file purpose "approval_attachment")',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUUID('4', { each: true })
  attachmentIds?: string[];
}

export class MeterSheetQueryDto {
  @ApiProperty()
  @IsUUID()
  property!: string;

  @ApiProperty({ example: '2701', description: 'Periode invoice YYMM' })
  @Matches(PERIOD_RE, { message: 'Periode harus YYMM.' })
  period!: string;
}

export class MeterReadingDto {
  @ApiProperty()
  @IsUUID()
  roomId!: string;

  @ApiProperty({
    example: '2701',
    description: 'Periode invoice yang akan menagih pemakaian ini',
  })
  @Matches(PERIOD_RE, { message: 'Periode harus YYMM.' })
  period!: string;

  @ApiPropertyOptional({
    description:
      'Wajib hanya untuk pencatatan pertama kamar; selanjutnya diambil dari angka akhir periode sebelumnya',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  startKwh?: number;

  @ApiProperty({ example: 1272 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9_999_999)
  endKwh!: number;

  @ApiPropertyOptional({ description: 'File purpose "meter_photo"' })
  @IsOptional()
  @IsUUID()
  photoId?: string;
}
