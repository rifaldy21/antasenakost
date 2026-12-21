import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MAX_ROOMS_PER_FLOOR, MIN_MONTHLY_PRICE } from '../rooms/room-rules';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
/** Wajib ada bila dikirim; `null` ditolak (beda dengan @IsOptional yang menerima null). */
const NotNullIfPresent = () =>
  ValidateIf((_o: unknown, v: unknown) => v !== undefined);
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** P-01–P-09 + parameter tambahan (FR-M2-05, T-10). Semua opsional: hanya field yang dikirim yang diubah. */
export class PropertySettingsDto {
  @ApiPropertyOptional({ example: '14:00' })
  @NotNullIfPresent()
  @Matches(TIME_RE, { message: 'Format jam HH:MM.' })
  checkInTime?: string;

  @ApiPropertyOptional({ example: '12:00' })
  @NotNullIfPresent()
  @Matches(TIME_RE, { message: 'Format jam HH:MM.' })
  checkOutTime?: string;

  @ApiPropertyOptional({ description: 'P-02 masa hold booking (jam)' })
  @NotNullIfPresent()
  @IsInt()
  @Min(1)
  @Max(168)
  holdHours?: number;

  @ApiPropertyOptional({ description: 'P-03 tanggal jatuh tempo (1–28)' })
  @NotNullIfPresent()
  @IsInt()
  @Min(1)
  @Max(28)
  dueDay?: number;

  @ApiPropertyOptional({ description: 'P-04 invoice terbit H-n (1–14)' })
  @NotNullIfPresent()
  @IsInt()
  @Min(1)
  @Max(14)
  invoiceLeadDays?: number;

  @ApiPropertyOptional({ description: 'P-05 denda per hari (Rp)' })
  @NotNullIfPresent()
  @IsInt()
  @Min(0)
  lateFeePerDay?: number;

  @ApiPropertyOptional({
    description: 'Masa tenggang denda (hari), menunggu Q-01',
  })
  @NotNullIfPresent()
  @IsInt()
  @Min(0)
  @Max(31)
  lateFeeGraceDays?: number;

  @ApiPropertyOptional({
    description: 'Batas maksimal denda (Rp). null = tanpa batas',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  lateFeeCap?: number | null;

  @ApiPropertyOptional({ description: 'P-06 deposit standar (Rp)' })
  @NotNullIfPresent()
  @IsInt()
  @Min(0)
  defaultDeposit?: number;

  @ApiPropertyOptional({ description: 'P-07 batas diskon tanpa approval (Rp)' })
  @NotNullIfPresent()
  @IsInt()
  @Min(0)
  discountCap?: number;

  @ApiPropertyOptional({
    description:
      'Ambang refund tanpa approval (Rp). null = semua refund perlu approval',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  refundApprovalCap?: number | null;

  @ApiPropertyOptional({
    description: 'Tarif listrik (Rp/kWh), menunggu Q-05',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  electricityTariff?: number | null;

  @ApiPropertyOptional({
    description: 'Air flat per bulan (Rp), menunggu Q-05',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  waterFlatFee?: number | null;

  @ApiPropertyOptional({
    description: 'P-09 target pendapatan bulanan (Rp)',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  monthlyTarget?: number | null;

  @ApiPropertyOptional({ example: 'BCA' })
  @NotNullIfPresent()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  bankName?: string;

  @ApiPropertyOptional({ example: '1234567890' })
  @NotNullIfPresent()
  @Matches(/^\d{6,20}$/, { message: 'Nomor rekening 6–20 digit angka.' })
  accountNo?: string;

  @ApiPropertyOptional({ example: 'PT Antasena Tropical' })
  @NotNullIfPresent()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  accountName?: string;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Gambar QRIS merchant (file purpose "qris"). null = hapus QRIS.',
  })
  @IsOptional()
  @IsUUID()
  qrisFileId?: string | null;
}

export const DEFAULT_ROOM_TYPES = [
  {
    name: 'Standard',
    defaultArea: 12,
    defaultMonthly: 1_500_000,
    defaultDaily: 150_000,
  },
  {
    name: 'Deluxe',
    defaultArea: 16,
    defaultMonthly: 1_900_000,
    defaultDaily: 190_000,
  },
  {
    name: 'Suite',
    defaultArea: 20,
    defaultMonthly: 2_400_000,
    defaultDaily: 240_000,
  },
] as const;

/** FR-M2-04: kamar awal dibuat otomatis lantai × kamar per lantai. */
/** Nomor kamar satu lantai (jumlah & nomor bebas). Format nomor dicek di layoutRooms(). */
export class FloorLayoutDto {
  @ApiProperty({ minimum: 1, maximum: 20 })
  @IsInt()
  @Min(1)
  @Max(20)
  floor!: number;

  @ApiProperty({ type: [String], example: ['101', '102', '102A'] })
  @IsArray()
  @ArrayMaxSize(MAX_ROOMS_PER_FLOOR)
  @IsString({ each: true })
  numbers!: string[];
}

export class AutoRoomsDto {
  @ApiPropertyOptional({
    type: [FloorLayoutDto],
    description:
      'Susunan manual: jumlah & nomor kamar per lantai. Bila diisi, perFloor & numbering diabaikan.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => FloorLayoutDto)
  layout?: FloorLayoutDto[];

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 50,
    description: 'Wajib bila layout kosong',
  })
  @ValidateIf((o: AutoRoomsDto) => !o.layout)
  @IsInt()
  @Min(1)
  @Max(MAX_ROOMS_PER_FLOOR)
  perFloor?: number;

  @ApiPropertyOptional({
    enum: ['FLOOR', 'SEQ'],
    description: 'Wajib bila layout kosong',
  })
  @ValidateIf((o: AutoRoomsDto) => !o.layout)
  @IsIn(['FLOOR', 'SEQ'])
  numbering?: 'FLOOR' | 'SEQ';

  @ApiProperty({ enum: DEFAULT_ROOM_TYPES.map((t) => t.name) })
  @IsIn(DEFAULT_ROOM_TYPES.map((t) => t.name))
  roomType!: string;

  @ApiProperty()
  @IsInt()
  @Min(MIN_MONTHLY_PRICE, { message: 'Harga bulanan minimal Rp 100.000.' })
  monthlyPrice!: number;

  @ApiProperty()
  @IsInt()
  @Min(0)
  dailyPrice!: number;
}

class PropertyBaseDto {
  @ApiProperty({ example: 'Kost Living Depok' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: 'Depok' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  city!: string;

  @ApiProperty({ example: 'Jl. Margonda Raya No. 12, Pondok Cina' })
  @Transform(trim)
  @IsString()
  @MinLength(10, { message: 'Tulis alamat lengkap (minimal 10 karakter).' })
  @MaxLength(300)
  address!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUrl(
    { require_protocol: true, protocols: ['https', 'http'] },
    { message: 'Tautan Google Maps tidak valid.' },
  )
  mapsUrl?: string | null;

  @ApiProperty({ description: 'Pengguna penanggung jawab (PIC)' })
  @IsUUID()
  picUserId!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(/^0\d{8,13}$/, { message: 'No. WhatsApp diawali 0, 9–14 digit.' })
  phone?: string | null;

  @ApiProperty({ minimum: 1, maximum: 20 })
  @IsInt()
  @Min(1)
  @Max(20)
  floors!: number;

  @ApiPropertyOptional({
    description:
      'Kapasitas kamar. Default lantai × kamar per lantai bila kamar dibuat otomatis.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  roomCapacity?: number;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  facilities!: string[];

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  photoIds!: string[];
}

export class CreatePropertyDto extends PropertyBaseDto {
  @ApiProperty({
    example: 'DPK',
    description: 'BR-24: 3 huruf kapital, unik, tidak bisa diubah',
  })
  @Matches(/^[A-Z]{3}$/, {
    message: 'Kode properti 3 huruf kapital, mis. DPK.',
  })
  code!: string;

  @ApiProperty({
    type: PropertySettingsDto,
    description: 'Rekening (bankName, accountNo, accountName) wajib diisi',
  })
  @ValidateNested()
  @Type(() => PropertySettingsDto)
  settings!: PropertySettingsDto;

  @ApiPropertyOptional({
    type: AutoRoomsDto,
    description: 'Kosongkan bila kamar ditambah manual nanti',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => AutoRoomsDto)
  rooms?: AutoRoomsDto;
}

/** Kode properti sengaja tidak ada: BR-24 (tidak bisa diubah). */
export class UpdatePropertyDto {
  @ApiPropertyOptional()
  @NotNullIfPresent()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional()
  @NotNullIfPresent()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  city?: string;

  @ApiPropertyOptional()
  @NotNullIfPresent()
  @Transform(trim)
  @IsString()
  @MinLength(10, { message: 'Tulis alamat lengkap (minimal 10 karakter).' })
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUrl(
    { require_protocol: true, protocols: ['https', 'http'] },
    { message: 'Tautan Google Maps tidak valid.' },
  )
  mapsUrl?: string | null;

  @ApiPropertyOptional()
  @NotNullIfPresent()
  @IsUUID()
  picUserId?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(/^0\d{8,13}$/, { message: 'No. WhatsApp diawali 0, 9–14 digit.' })
  phone?: string | null;

  @ApiPropertyOptional()
  @NotNullIfPresent()
  @IsInt()
  @Min(1)
  @Max(20)
  floors?: number;

  @ApiPropertyOptional()
  @NotNullIfPresent()
  @IsInt()
  @Min(1)
  @Max(1000)
  roomCapacity?: number;

  @ApiPropertyOptional({ type: [String] })
  @NotNullIfPresent()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  facilities?: string[];

  @ApiPropertyOptional({ type: [String] })
  @NotNullIfPresent()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  photoIds?: string[];
}
