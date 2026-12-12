import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class NotificationQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize: number = 20;

  @ApiPropertyOptional({ description: 'Hanya yang belum dibaca' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  unread?: boolean;
}

export class NotificationItem {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiProperty({ type: String, nullable: true }) link!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  readAt!: Date | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: Date;
}

export class UnreadCount {
  @ApiProperty() count!: number;
}

export class PushKeys {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  p256dh!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(100)
  auth!: string;
}

/** Bentuk `PushSubscription.toJSON()` dari browser. */
export class PushSubscribeDto {
  @ApiProperty({ example: 'https://fcm.googleapis.com/fcm/send/…' })
  @IsUrl({ protocols: ['https'], require_tld: false })
  @MaxLength(1000)
  endpoint!: string;

  @ApiProperty({ type: PushKeys })
  @ValidateNested()
  @Type(() => PushKeys)
  keys!: PushKeys;
}

export class PushUnsubscribeDto {
  @ApiProperty()
  @IsString()
  @MaxLength(1000)
  endpoint!: string;
}

export class PushKeyResponse {
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ type: String, nullable: true }) publicKey!: string | null;
}
