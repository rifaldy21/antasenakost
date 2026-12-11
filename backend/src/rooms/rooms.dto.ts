import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  MAX_BULK_ROOMS,
  MIN_MONTHLY_PRICE,
  ROOM_NUMBER_RE,
} from './room-rules';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const NotNullIfPresent = () =>
  ValidateIf((_o: unknown, v: unknown) => v !== undefined);

export class RoomTypeQueryDto {
  @ApiProperty()
  @IsUUID()
  property!: string;
}

export class CreateRoomTypeDto {
  @ApiProperty()
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ example: 'Deluxe Balkon' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  name!: string;

  @ApiProperty({ description: 'Luas default (m²)' })
  @IsInt()
  @Min(4)
  @Max(200)
  defaultArea!: number;

  @ApiProperty()
  @IsInt()
  @Min(MIN_MONTHLY_PRICE, { message: 'Harga bulanan minimal Rp 100.000.' })
  defaultMonthly!: number;

  @ApiProperty()
  @IsInt()
  @Min(0)
  defaultDaily!: number;
}

export class UpdateRoomTypeDto {
  @ApiPropertyOptional()
  @NotNullIfPresent()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  name?: string;

  @ApiPropertyOptional()
  @NotNullIfPresent()
  @IsInt()
  @Min(4)
  @Max(200)
  defaultArea?: number;

  @ApiPropertyOptional({
    description: 'Hanya untuk kamar baru; harga kamar yang ada tidak berubah',
  })
  @NotNullIfPresent()
  @IsInt()
  @Min(MIN_MONTHLY_PRICE, { message: 'Harga bulanan minimal Rp 100.000.' })
  defaultMonthly?: number;

  @ApiPropertyOptional()
  @NotNullIfPresent()
  @IsInt()
  @Min(0)
  defaultDaily?: number;
}

/** S2-07: satu kamar (1 nomor) atau banyak sekaligus (maks. 30) di satu lantai. */
export class CreateRoomsDto {
  @ApiProperty()
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  floor!: number;

  @ApiProperty({ type: [String], example: ['118', '118A'] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Isi nomor kamar.' })
  @ArrayMaxSize(MAX_BULK_ROOMS, {
    message: `Maksimal ${MAX_BULK_ROOMS} kamar sekali simpan.`,
  })
  @ArrayUnique()
  @Matches(ROOM_NUMBER_RE, {
    each: true,
    message:
      'Nomor kamar 3–4 digit, boleh diakhiri huruf (mis. 118 atau 118A).',
  })
  numbers!: string[];

  @ApiProperty()
  @IsUUID()
  roomTypeId!: string;

  @ApiProperty()
  @IsInt()
  @Min(4)
  @Max(200)
  area!: number;

  @ApiProperty()
  @IsInt()
  @Min(MIN_MONTHLY_PRICE, { message: 'Harga bulanan minimal Rp 100.000.' })
  monthlyPrice!: number;

  @ApiProperty()
  @IsInt()
  @Min(0)
  dailyPrice!: number;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  facilities!: string[];

  @ApiProperty({ enum: ['TOKEN', 'POSTPAID', 'INCLUDED'] })
  @IsIn(['TOKEN', 'POSTPAID', 'INCLUDED'])
  meterType!: 'TOKEN' | 'POSTPAID' | 'INCLUDED';

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(/^\d{6,20}$/, { message: 'No. meter 6–20 digit angka.' })
  meterNo?: string | null;

  @ApiProperty({ enum: ['AVAILABLE', 'MAINTENANCE', 'CLEANING'] })
  @IsIn(['AVAILABLE', 'MAINTENANCE', 'CLEANING'])
  status!: 'AVAILABLE' | 'MAINTENANCE' | 'CLEANING';

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  photoIds!: string[];
}

export class ChangeStatusDto {
  @ApiProperty({ enum: ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'CLEANING'] })
  @IsIn(['AVAILABLE', 'RESERVED', 'OCCUPIED', 'MAINTENANCE', 'CLEANING'])
  to!: 'AVAILABLE' | 'RESERVED' | 'OCCUPIED' | 'MAINTENANCE' | 'CLEANING';

  @ApiProperty({ description: 'BR-08: wajib' })
  @Transform(trim)
  @IsString({ message: 'Alasan wajib diisi.' })
  @MinLength(3, { message: 'Alasan wajib diisi (minimal 3 karakter).' })
  @MaxLength(300)
  reason!: string;
}

export class PriceChangeDto {
  @ApiProperty()
  @IsInt()
  @Min(MIN_MONTHLY_PRICE, { message: 'Harga bulanan minimal Rp 100.000.' })
  newMonthly!: number;

  @ApiPropertyOptional({
    description: 'Kosongkan bila harga harian tidak berubah',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  newDaily?: number;

  @ApiProperty({
    example: '2027-02-01',
    description: 'Tanggal berlaku (WIB), tidak boleh lampau',
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal YYYY-MM-DD.' })
  effectiveDate!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Tulis alasan perubahan harga.' })
  @MaxLength(300)
  reason!: string;
}
