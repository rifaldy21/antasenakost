import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ItemCondition } from '@prisma/client';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class TodayQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  property?: string;

  @ApiPropertyOptional({
    default: 7,
    description: 'Sertakan jadwal N hari ke depan',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(31)
  days: number = 7;
}

export class ChecklistItemDto {
  @ApiProperty({ example: 'AC' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @ApiProperty({ enum: ItemCondition })
  @IsEnum(ItemCondition)
  condition!: ItemCondition;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class CheckinDto {
  @ApiProperty({ type: [ChecklistItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => ChecklistItemDto)
  items!: ChecklistItemDto[];

  @ApiProperty({
    description:
      'Foto kondisi awal (file purpose "inspection_photo"), minimal 3',
  })
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  photoIds!: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional({
    description:
      'Kunci unik dari perangkat; kiriman ulang (offline) tidak dobel',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  idempotencyKey?: string;
}

export class CheckoutItemDto extends ChecklistItemDto {
  @ApiProperty({ example: 200_000, description: 'Biaya kerusakan (Rp)' })
  @IsInt()
  @Min(0)
  damageCost!: number;
}

export class CheckoutPreviewDto {
  @ApiProperty({ type: [CheckoutItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => CheckoutItemDto)
  items!: CheckoutItemDto[];
}

export class CheckoutDto extends CheckoutPreviewDto {
  @ApiPropertyOptional({ description: 'Foto kondisi akhir (inspection_photo)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  photoIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  idempotencyKey?: string;
}

export class RefundPaidDto {
  @ApiProperty({ enum: ['TRANSFER', 'CASH'] })
  @IsIn(['TRANSFER', 'CASH'])
  method!: 'TRANSFER' | 'CASH';
}
