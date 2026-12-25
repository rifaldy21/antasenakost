import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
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
import { TicketCategory, TicketPriority, TicketStatus } from '@prisma/client';
import { ListQueryDto } from '../common/http/pagination';
import { FILE_PURPOSES } from '../files/file-rules';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Maksimal lampiran per laporan (foto/video). */
export const MAX_TICKET_ATTACHMENTS = 5;

/** FR-M12-01: laporan dari portal penghuni. Properti & kamar diambil dari kontrak aktif. */
export class CreateTicketDto {
  @ApiProperty({ enum: TicketCategory })
  @IsEnum(TicketCategory)
  category!: TicketCategory;

  @ApiProperty({ enum: TicketPriority })
  @IsEnum(TicketPriority)
  priority!: TicketPriority;

  @ApiProperty({ example: 'AC tidak dingin' })
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Judul minimal 3 karakter.' })
  @MaxLength(120)
  title!: string;

  @ApiProperty({ example: 'Sejak kemarin malam AC hanya keluar angin.' })
  @Transform(trim)
  @IsString()
  @MinLength(10, { message: 'Detail minimal 10 karakter.' })
  @MaxLength(2000)
  detail!: string;

  @ApiProperty({ example: 'Hari ini 16.00–18.00' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  visitWindow!: string;

  @ApiProperty({ description: 'Teknisi boleh masuk saat penghuni tidak ada' })
  @IsBoolean()
  allowEnter!: boolean;

  @ApiPropertyOptional({
    description: `Foto/video (file purpose "ticket_attachment"), maks. ${MAX_TICKET_ATTACHMENTS}`,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_TICKET_ATTACHMENTS)
  @IsUUID('4', { each: true })
  attachmentIds?: string[];
}

export class RateTicketDto {
  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional({ description: 'Komentar penghuni' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  comment?: string;
}

export class ReopenTicketDto {
  @ApiProperty({ description: 'Apa yang masih bermasalah' })
  @Transform(trim)
  @IsString()
  @MinLength(5, { message: 'Jelaskan singkat apa yang masih bermasalah.' })
  @MaxLength(1000)
  reason!: string;
}

/** Unggah dari portal: bukti transfer atau lampiran laporan kerusakan. */
export const PORTAL_PURPOSES = ['payment_proof', 'ticket_attachment'] as const;
export type PortalPurpose = (typeof PORTAL_PURPOSES)[number];
export const PORTAL_TYPES = [
  ...new Set(PORTAL_PURPOSES.flatMap((p) => FILE_PURPOSES[p].types)),
];

const TABS = ['ACTIVE', 'ALL', ...Object.values(TicketStatus)] as const;
export type TicketTab = (typeof TABS)[number];

export class TicketQueryDto extends ListQueryDto {
  @ApiPropertyOptional({
    enum: TABS,
    default: 'ACTIVE',
    description: 'ACTIVE = Baru, Diproses, Menunggu suku cadang',
  })
  @IsOptional()
  @IsIn(TABS)
  status: TicketTab = 'ACTIVE';

  @ApiPropertyOptional({ description: 'Hanya tiket yang ditugaskan ke saya' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  mine?: boolean;
}

/** KPI penyelesaian tugas per petugas; periode bulan WIB (default bulan berjalan). */
export class TicketKpiQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  property?: string;

  @ApiPropertyOptional({ example: '2026-12' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Format periode YYYY-MM.' })
  month?: string;
}

export class TicketSummaryQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  property?: string;
}

/** FR-M12-05/06: penugasan, status, urgensi. Catatan opsional ikut tampil di timeline. */
export class UpdateTicketDto {
  @ApiPropertyOptional({
    description: 'Id staff (null = lepas penugasan)',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  assigneeId?: string | null;

  @ApiPropertyOptional({ enum: TicketStatus })
  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;

  @ApiPropertyOptional({
    enum: TicketPriority,
    description: 'Ubah urgensi; batas SLA dihitung ulang dari waktu laporan',
  })
  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  @ApiPropertyOptional({ description: 'Catatan untuk penghuni' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class TicketNoteDto {
  @ApiProperty({ description: 'Catatan staff, terlihat oleh penghuni' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  text!: string;
}

export class TicketMaintenanceDto {
  @ApiPropertyOptional({ description: 'Keterangan tambahan' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  note?: string;
}
