import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { ListQueryDto } from '../common/http/pagination';

/** `DONE` = semua yang sudah diputus/dibatalkan (tab Riwayat). */
const STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'DONE',
] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = [
  'DISCOUNT',
  'LATE_FEE_WAIVER',
  'DEPOSIT_REFUND',
  'BLACKLIST',
  'PRICE_CHANGE',
  'INVOICE_CANCELLATION',
  'BLACKLIST_BOOKING',
] as const;

export class ApprovalQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];

  @ApiPropertyOptional({ enum: TYPES })
  @IsOptional()
  @IsIn(TYPES)
  type?: (typeof TYPES)[number];

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Riwayat: diputus sejak tanggal ini (WIB)',
  })
  @IsOptional()
  @Matches(DATE, { message: 'Format tanggal YYYY-MM-DD.' })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Riwayat: diputus sampai tanggal ini (WIB)',
  })
  @IsOptional()
  @Matches(DATE, { message: 'Format tanggal YYYY-MM-DD.' })
  to?: string;
}

export class DecideDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsIn(['APPROVED', 'REJECTED'])
  decision!: 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional({ description: 'Wajib diisi bila menolak.' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @ValidateIf(
    (o: DecideDto) => o.decision === 'REJECTED' || o.note !== undefined,
  )
  @IsString({ message: 'Alasan penolakan wajib diisi.' })
  @MaxLength(500)
  note?: string;
}
