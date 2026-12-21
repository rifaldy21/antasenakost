import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PASSWORD_MIN, PASSWORD_MSG, PASSWORD_RE } from './password-rules';

const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** Aturan password baru (dipakai di atur password, tambah pengguna, ubah password). */
export const IsNewPassword = () =>
  applyDecorators(
    ApiProperty({
      example: 'RahasiaKuat2027',
      description: 'Minimal 8 karakter, mengandung huruf dan angka',
    }),
    IsString(),
    MinLength(PASSWORD_MIN, {
      message: `Password minimal ${PASSWORD_MIN} karakter.`,
    }),
    MaxLength(200),
    Matches(PASSWORD_RE, { message: PASSWORD_MSG }),
  );

export class LoginDto {
  @ApiProperty({ example: 'budi@antasena.id' })
  @Transform(trimLower)
  @IsEmail({}, { message: 'Format email tidak valid.' })
  email!: string;

  @ApiProperty({ example: 'demo1234' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;
}

export class SetPasswordDto {
  @ApiProperty({ description: 'Token dari tautan email reset password' })
  @IsString()
  @MinLength(20)
  token!: string;

  @IsNewPassword()
  password!: string;
}

/** Login portal penghuni: email + password yang dikirim lewat email. */
export class TenantLoginDto extends LoginDto {}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'john@penghuni.id' })
  @Transform(trimLower)
  @IsEmail({}, { message: 'Format email tidak valid.' })
  email!: string;
}

const phone = ({ value }: { value: unknown }) =>
  typeof value === 'string'
    ? value.replace(/[^\d+]/g, '').replace(/^\+?62/, '0')
    : value;

export class OtpRequestDto {
  @ApiProperty({
    example: '081200000001',
    description: 'Nomor WhatsApp penghuni',
  })
  @Transform(phone)
  @Matches(/^08\d{8,12}$/, { message: 'Nomor WhatsApp tidak valid (08…).' })
  phone!: string;
}

export class OtpVerifyDto extends OtpRequestDto {
  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'Kode terdiri dari 6 angka.' })
  code!: string;
}
