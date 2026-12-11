import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'budi@antasena.id' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Format email tidak valid.' })
  email!: string;

  @ApiProperty({ example: 'demo1234' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;
}

export class SetPasswordDto {
  @ApiProperty({ description: 'Token dari tautan email undangan/reset' })
  @IsString()
  @MinLength(20)
  token!: string;

  @ApiProperty({
    example: 'RahasiaKuat2027',
    description: 'Minimal 8 karakter, mengandung huruf dan angka',
  })
  @IsString()
  @MinLength(8, { message: 'Password minimal 8 karakter.' })
  @MaxLength(200)
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, {
    message: 'Password harus mengandung huruf dan angka.',
  })
  password!: string;
}
