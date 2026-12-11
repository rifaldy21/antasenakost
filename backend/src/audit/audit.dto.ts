import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { ListQueryDto } from '../common/http/pagination';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class AuditQueryDto extends ListQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Tanggal awal (WIB), YYYY-MM-DD',
  })
  @IsOptional()
  @Matches(DATE, { message: 'from harus YYYY-MM-DD' })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Tanggal akhir inklusif (WIB), YYYY-MM-DD',
  })
  @IsOptional()
  @Matches(DATE, { message: 'to harus YYYY-MM-DD' })
  to?: string;
}
