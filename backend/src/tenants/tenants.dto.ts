import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { TenantStatus } from '@prisma/client';
import { ListQueryDto } from '../common/http/pagination';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
/** "0812-3456 7890" / "+62812..." → "081234567890". */
const phone = ({ value }: { value: unknown }) =>
  typeof value === 'string'
    ? value.replace(/[^\d+]/g, '').replace(/^\+?62/, '0')
    : value;
/** Email penghuni: huruf kecil; string kosong = tidak ada email. */
const email = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() || null : value;
const EMAIL_MSG = 'Format email tidak valid.';
const digits = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/\D/g, '') : value;
const NotNullIfPresent = () =>
  ValidateIf((_o: unknown, v: unknown) => v !== undefined);

export const NIK_RE = /^\d{16}$/;
export const PHONE_RE = /^08\d{8,12}$/;
const NIK_MSG = 'NIK harus 16 digit angka.';
const PHONE_MSG = 'No. HP harus diawali 08 dan berisi 10–14 digit.';

export class TenantQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: TenantStatus })
  @IsOptional()
  @IsEnum(TenantStatus)
  status?: TenantStatus;
}

export class CheckNikQueryDto {
  @ApiProperty({ example: '3271000000000012' })
  @Transform(digits)
  @Matches(NIK_RE, { message: NIK_MSG })
  nik: string;
}

export class CreateTenantDto {
  @ApiProperty({ description: 'Properti tempat tenant didaftarkan' })
  @IsUUID()
  propertyId: string;

  @ApiProperty({ example: 'Nadia Putri' })
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Nama lengkap minimal 3 huruf.' })
  @MaxLength(100)
  fullName: string;

  @ApiProperty({ example: '3201000000007731' })
  @Transform(digits)
  @Matches(NIK_RE, { message: NIK_MSG })
  nik: string;

  @ApiProperty({ example: '081200005507' })
  @Transform(phone)
  @Matches(PHONE_RE, { message: PHONE_MSG })
  phone: string;

  @ApiPropertyOptional({
    example: 'nadia@gmail.com',
    description:
      'Email login portal penghuni. Bila diisi, password awal dikirim ke email ini.',
  })
  @IsOptional()
  @Transform(email)
  @IsEmail({}, { message: EMAIL_MSG })
  @MaxLength(200)
  email?: string | null;

  @ApiPropertyOptional({ example: 'Andre (kakak)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  emergencyName?: string;

  @ApiPropertyOptional({ example: '081500002290' })
  @IsOptional()
  @Transform(phone)
  @Matches(PHONE_RE, { message: `Kontak darurat: ${PHONE_MSG}` })
  emergencyPhone?: string;

  @ApiProperty({ description: 'File purpose "ktp" (kamera belakang)' })
  @IsUUID()
  ktpPhotoId: string;

  @ApiProperty({ description: 'File purpose "selfie" (kamera depan)' })
  @IsUUID()
  selfiePhotoId: string;
}

export class UpdateTenantDto {
  @ApiPropertyOptional()
  @NotNullIfPresent()
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Nama lengkap minimal 3 huruf.' })
  @MaxLength(100)
  fullName?: string;

  @ApiPropertyOptional({ description: 'Ubah NIK (mis. salah ketik)' })
  @NotNullIfPresent()
  @Transform(digits)
  @Matches(NIK_RE, { message: NIK_MSG })
  nik?: string;

  @ApiPropertyOptional()
  @NotNullIfPresent()
  @Transform(phone)
  @Matches(PHONE_RE, { message: PHONE_MSG })
  phone?: string;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Ubah email login portal. Email baru menerima password baru; null mencabut akses portal.',
  })
  @IsOptional()
  @Transform(email)
  @IsEmail({}, { message: EMAIL_MSG })
  @MaxLength(200)
  email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  emergencyName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(phone)
  @Matches(PHONE_RE, { message: `Kontak darurat: ${PHONE_MSG}` })
  emergencyPhone?: string | null;

  @ApiPropertyOptional()
  @NotNullIfPresent()
  @IsUUID()
  ktpPhotoId?: string;

  @ApiPropertyOptional()
  @NotNullIfPresent()
  @IsUUID()
  selfiePhotoId?: string;
}

export class BlacklistDto {
  @ApiProperty({ example: 'Merusak fasilitas dan menunggak 3 bulan.' })
  @Transform(trim)
  @IsString()
  @MinLength(10, { message: 'Alasan minimal 10 karakter.' })
  @MaxLength(500)
  reason: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      'File purpose "approval_attachment". Wajib minimal 1 untuk pengajuan oleh staff (BR-18).',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  attachmentIds?: string[];
}

export const TENANT_DOCUMENTS = ['ktp', 'selfie'] as const;
export type TenantDocument = (typeof TENANT_DOCUMENTS)[number];

export class TenantDocumentParams {
  @ApiProperty()
  @IsUUID()
  id: string;

  @ApiProperty({ enum: TENANT_DOCUMENTS })
  @IsIn(TENANT_DOCUMENTS)
  kind: TenantDocument;
}
