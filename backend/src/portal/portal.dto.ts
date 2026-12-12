import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { FILE_PURPOSES } from '../files/file-rules';

const PROOF_TYPES = FILE_PURPOSES.payment_proof.types;

/** Unggah bukti transfer dari portal: peruntukan selalu `payment_proof`. */
export class PortalPresignDto {
  @ApiProperty({ example: 'bukti-transfer.jpg' })
  @IsString()
  @MaxLength(200)
  fileName!: string;

  @ApiProperty({ enum: [...PROOF_TYPES] })
  @IsIn([...PROOF_TYPES], {
    message: 'Bukti transfer harus berupa foto (JPG/PNG/WEBP/HEIC) atau PDF.',
  })
  contentType!: string;

  @ApiProperty({ description: 'Ukuran byte' })
  @IsInt()
  @Min(1)
  @Max(FILE_PURPOSES.payment_proof.maxBytes, {
    message: 'Ukuran file terlalu besar.',
  })
  size!: number;
}

export class PortalProofDto {
  @ApiProperty({
    description: 'Id file dari /portal/files/presign yang sudah dikonfirmasi',
  })
  @IsUUID()
  proofFileId!: string;
}
