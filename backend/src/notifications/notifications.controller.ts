import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CurrentPrincipal,
  ForAudience,
  type Principal,
} from '../auth/decorators';
import {
  NotificationQueryDto,
  PushKeyResponse,
  PushSubscribeDto,
  PushUnsubscribeDto,
  UnreadCount,
} from './notifications.dto';
import { NotificationsService } from './notifications.service';

/** Lonceng notifikasi (S7-06.2), untuk pengelola dan penghuni. */
@ApiTags('notifications')
@ForAudience('any')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentPrincipal() p: Principal, @Query() q: NotificationQueryDto) {
    return this.notifications.list(p, q);
  }

  @Get('unread-count')
  @ApiOkResponse({ type: UnreadCount })
  unread(@CurrentPrincipal() p: Principal) {
    return this.notifications.unreadCount(p);
  }

  @Post('read-all')
  @HttpCode(200)
  @ApiOkResponse({ type: UnreadCount })
  readAll(@CurrentPrincipal() p: Principal) {
    return this.notifications.readAll(p);
  }

  @Post(':id/read')
  @HttpCode(200)
  @ApiOkResponse({ type: UnreadCount })
  read(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.read(p, id);
  }
}

/** Langganan Web Push per perangkat (S7-06.1). */
@ApiTags('notifications')
@ForAudience('any')
@Controller('push')
export class PushController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('key')
  @ApiOkResponse({ type: PushKeyResponse })
  key() {
    return this.notifications.pushKey();
  }

  @Post('subscribe')
  @HttpCode(200)
  subscribe(
    @CurrentPrincipal() p: Principal,
    @Body() dto: PushSubscribeDto,
    @Req() req: Request,
  ) {
    return this.notifications.subscribe(p, dto, req.headers['user-agent']);
  }

  @Post('unsubscribe')
  @HttpCode(200)
  unsubscribe(
    @CurrentPrincipal() p: Principal,
    @Body() dto: PushUnsubscribeDto,
  ) {
    return this.notifications.unsubscribe(p, dto.endpoint);
  }
}
