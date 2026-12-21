import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsNewPassword } from '../auth/auth.dto';
import {
  PROPERTY_PERMISSIONS,
  STAFF_PERMISSIONS,
  type Permission,
} from '../auth/permissions';

const ROLES = ['SUPERADMIN', 'OWNER', 'STAFF'] as const;
const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateUserDto {
  @ApiProperty({ example: 'Sinta' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: 'sinta@antasena.id' })
  @Transform(trimLower)
  @IsEmail({}, { message: 'Format email tidak valid.' })
  email!: string;

  /** Peran dari GET /roles. Wajib diisi salah satu: roleId atau role (peran bawaan). */
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roleId?: string;

  /** Kompatibilitas: kunci peran bawaan. */
  @ApiPropertyOptional({ enum: ROLES })
  @IsOptional()
  @IsIn(ROLES)
  role?: (typeof ROLES)[number];

  @ApiPropertyOptional({ example: '081234567890' })
  @IsOptional()
  @Matches(/^0\d{8,13}$/, { message: 'No. HP diawali 0, 9–14 digit.' })
  phone?: string;

  /** Diisi langsung oleh Super Admin (tanpa undangan email). */
  @IsNewPassword()
  password!: string;
}

export class SetUserPasswordDto {
  @IsNewPassword()
  password!: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roleId?: string;

  /** Kompatibilitas: kunci peran bawaan. */
  @ApiPropertyOptional({ enum: ROLES })
  @IsOptional()
  @IsIn(ROLES)
  role?: (typeof ROLES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^0\d{8,13}$/, { message: 'No. HP diawali 0, 9–14 digit.' })
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AssignmentDto {
  @ApiProperty()
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ enum: PROPERTY_PERMISSIONS, isArray: true })
  @IsArray()
  @ArrayUnique()
  @IsIn(PROPERTY_PERMISSIONS, { each: true })
  permissions!: Permission[];
}

export class SetAssignmentsDto {
  @ApiProperty({ type: [AssignmentDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AssignmentDto)
  assignments!: AssignmentDto[];
}

export class CeilingDto {
  @ApiProperty({ enum: STAFF_PERMISSIONS, isArray: true })
  @IsArray()
  @ArrayUnique()
  @IsIn(STAFF_PERMISSIONS, { each: true })
  permissions!: Permission[];
}
