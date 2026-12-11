import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { ListQueryDto } from '../common/http/pagination';

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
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
