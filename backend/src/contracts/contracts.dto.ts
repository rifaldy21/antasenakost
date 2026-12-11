import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ContractStatus, PaymentMethod } from '@prisma/client';
import { ListQueryDto } from '../common/http/pagination';
import { CONTRACT_MONTHS } from './contract-rules';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Langkah 3 wizard (FR-M5-05). Nilai kosong diisi dari pengaturan properti. */
export class ContractTermsDto {
  @ApiProperty()
  @IsUUID()
  roomId!: string;

  @ApiProperty({ example: '2027-01-01', description: 'Tanggal mulai (WIB)' })
  @Matches(DATE_RE, { message: 'Format tanggal YYYY-MM-DD.' })
  @IsISO8601({ strict: true }, { message: 'Tanggal mulai tidak valid.' })
  startDate!: string;

  @ApiProperty({ enum: CONTRACT_MONTHS })
  @IsIn(CONTRACT_MONTHS, { message: 'Durasi harus 1, 3, 6, atau 12 bulan.' })
  months!: number;

  @ApiPropertyOptional({ description: 'Default: P-06 deposit standar' })
  @IsOptional()
  @IsInt()
  @Min(0)
  deposit?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  bookingFee?: number;

  @ApiPropertyOptional({ default: 0, description: 'Diskon bulan pertama' })
  @IsOptional()
  @IsInt()
  @Min(0)
  discount?: number;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 28,
    description: 'Default: P-04',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(28)
  dueDay?: number;

  @ApiPropertyOptional({ description: 'Default: P-05' })
  @IsOptional()
  @IsInt()
  @Min(0)
  lateFeePerDay?: number;
}

export class PreviewContractDto extends ContractTermsDto {
  @ApiPropertyOptional({
    description: 'Untuk cek blacklist di pratinjau (opsional)',
  })
  @IsOptional()
  @IsUUID()
  tenantId?: string;
}

export class CreateContractDto extends ContractTermsDto {
  @ApiProperty()
  @IsUUID()
  tenantId!: string;

  @ApiPropertyOptional({
    description: 'Catatan untuk Owner bila kontrak perlu approval',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ContractQueryDto extends ListQueryDto {
  @ApiPropertyOptional({
    description: 'Satu atau beberapa status, dipisah koma',
    example: 'HOLD,AWAITING_SIGNATURE',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',').filter(Boolean) : value,
  )
  @IsEnum(ContractStatus, { each: true })
  status?: ContractStatus[];

  @ApiPropertyOptional({
    description:
      'FR-M5-11: kontrak berjalan/aktif yang berakhir dalam N hari (mis. 30)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(180)
  expiring?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  tenant?: string;
}

export class PayFeeDto {
  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @ApiPropertyOptional({ description: 'File purpose "payment_proof"' })
  @IsOptional()
  @IsUUID()
  proofFileId?: string;
}

export class SignedContractDto {
  @ApiProperty({ description: 'File purpose "contract_signed" (PDF/foto)' })
  @IsUUID()
  fileId!: string;
}

export class CancelContractDto {
  @ApiProperty({ example: 'Calon penghuni batal pindah.' })
  @Transform(trim)
  @IsString()
  @MinLength(5, { message: 'Alasan minimal 5 karakter.' })
  @MaxLength(500)
  reason!: string;
}

export class RenewContractDto {
  @ApiProperty({ enum: CONTRACT_MONTHS })
  @IsIn(CONTRACT_MONTHS, { message: 'Durasi harus 1, 3, 6, atau 12 bulan.' })
  months!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}
