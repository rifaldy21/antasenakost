import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { Paginated } from './api-response';

export const MAX_PAGE_SIZE = 100;

/** Query standar untuk endpoint daftar: ?page=1&pageSize=20&q=...&property=<uuid> */
export class ListQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: MAX_PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  pageSize: number = 20;

  @ApiPropertyOptional({ description: 'Kata kunci pencarian' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({
    description:
      'Filter satu properti (id). Kosong = semua properti dalam cakupan pengguna.',
  })
  @IsOptional()
  @IsUUID()
  property?: string;
}

/** Nilai `skip`/`take` untuk Prisma. */
export const toSkipTake = ({
  page,
  pageSize,
}: Pick<ListQueryDto, 'page' | 'pageSize'>) => ({
  skip: (page - 1) * pageSize,
  take: pageSize,
});

export function paginate<T>(
  items: T[],
  total: number,
  { page, pageSize }: Pick<ListQueryDto, 'page' | 'pageSize'>,
) {
  return new Paginated(items, {
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
}
