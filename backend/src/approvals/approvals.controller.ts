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
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser, RequirePerm } from '../auth/decorators';
import { ApprovalQueryDto, DecideDto } from './approvals.dto';
import { ApprovalsService } from './approvals.service';

/**
 * Permintaan persetujuan dibuat oleh modul domain lewat ApprovalsService.create
 * (bukan endpoint umum), agar payload yang dieksekusi selalu tervalidasi oleh modulnya.
 */
@ApiTags('approvals')
@Controller('approvals')
@RequirePerm('approve')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ApprovalQueryDto) {
    return this.approvals.list(user, q);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser) {
    return this.approvals.summary(user);
  }

  @Post(':id/decide')
  @HttpCode(200)
  decide(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideDto,
    @Req() req: Request,
  ) {
    return this.approvals.decide(user, id, dto, req.ip);
  }
}
