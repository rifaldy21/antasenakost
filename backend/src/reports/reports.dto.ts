import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export class PropertyQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  property?: string;
}

export class PeriodQueryDto extends PropertyQueryDto {
  @ApiPropertyOptional({
    example: '2026-07',
    description: 'Bulan awal (YYYY-MM). Bawaan: 5 bulan sebelum `to`.',
  })
  @IsOptional()
  @Matches(MONTH, { message: 'Format bulan YYYY-MM.' })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12',
    description: 'Bulan akhir (YYYY-MM). Bawaan: bulan ini.',
  })
  @IsOptional()
  @Matches(MONTH, { message: 'Format bulan YYYY-MM.' })
  to?: string;
}

export const REPORT_TYPES = ['revenue', 'occupancy', 'aging'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export class ExportQueryDto extends PeriodQueryDto {
  @ApiPropertyOptional({ enum: ['xlsx', 'pdf'], default: 'xlsx' })
  @IsOptional()
  @IsIn(['xlsx', 'pdf'])
  format: 'xlsx' | 'pdf' = 'xlsx';
}

export class SearchQueryDto {
  @ApiPropertyOptional({ description: 'Minimal 2 karakter' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2, { message: 'Ketik minimal 2 karakter.' })
  @MaxLength(60)
  q!: string;
}
