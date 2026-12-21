import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { FILE_PURPOSES } from '../files/file-rules';
import {
  PORTAL_PURPOSES,
  PORTAL_TYPES,
  type PortalPurpose,
} from '../tickets/tickets.dto';

const MAX_BYTES = Math.max(
  ...PORTAL_PURPOSES.map((p) => FILE_PURPOSES[p].maxBytes),
);

/**
 * Unggah dari portal: bukti transfer (`payment_proof`, default) atau foto/video laporan kerusakan
 * (`ticket_attachment`). Tipe & ukuran per peruntukan diperiksa lagi di FilesService.
 */
export class PortalPresignDto {
  @ApiPropertyOptional({ enum: PORTAL_PURPOSES, default: 'payment_proof' })
  @IsOptional()
  @IsIn([...PORTAL_PURPOSES])
  purpose: PortalPurpose = 'payment_proof';

  @ApiProperty({ example: 'bukti-transfer.jpg' })
  @IsString()
  @MaxLength(200)
  fileName!: string;

  @ApiProperty({ enum: PORTAL_TYPES })
  @IsIn(PORTAL_TYPES, {
    message:
      'Tipe file tidak didukung. Gunakan foto (JPG/PNG/WEBP/HEIC), PDF, atau video MP4/MOV.',
  })
  contentType!: string;

  @ApiProperty({ description: 'Ukuran byte' })
  @IsInt()
  @Min(1)
  @Max(MAX_BYTES, { message: 'Ukuran file terlalu besar.' })
  size!: number;
}

export const PORTAL_PAY_METHODS = ['TRANSFER', 'QRIS'] as const;

export class PortalProofDto {
  @ApiProperty({
    description: 'Id file dari /portal/files/presign yang sudah dikonfirmasi',
  })
  @IsUUID()
  proofFileId!: string;

  @ApiPropertyOptional({ enum: PORTAL_PAY_METHODS, default: 'TRANSFER' })
  @IsOptional()
  @IsIn([...PORTAL_PAY_METHODS])
  method: (typeof PORTAL_PAY_METHODS)[number] = 'TRANSFER';
}
