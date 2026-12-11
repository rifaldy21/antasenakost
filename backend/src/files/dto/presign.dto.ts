import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
import { FILE_PURPOSE_KEYS, type FilePurpose } from '../file-rules';

export class PresignUploadDto {
  @ApiProperty({ enum: FILE_PURPOSE_KEYS, example: 'payment_proof' })
  @IsIn(FILE_PURPOSE_KEYS)
  purpose!: FilePurpose;

  @ApiProperty({ example: 'bukti-transfer.jpg' })
  @IsString()
  @MaxLength(200)
  fileName!: string;

  @ApiProperty({ example: 'image/jpeg' })
  @IsString()
  contentType!: string;

  @ApiProperty({
    example: 345678,
    description: 'Ukuran file dalam byte (setelah kompresi di klien)',
  })
  @IsInt()
  @Min(1)
  @Max(50 * 1024 * 1024)
  size!: number;
}

export class PresignUploadResponse {
  @ApiProperty() fileId!: string;
  @ApiProperty({ description: 'URL tujuan POST multipart' }) url!: string;
  @ApiProperty({
    description: 'Field form yang wajib dikirim sebelum field "file"',
  })
  fields!: Record<string, string>;
  @ApiProperty() expiresAt!: string;
}

export class FileUrlResponse {
  @ApiProperty() url!: string;
  @ApiProperty() expiresAt!: string;
}
