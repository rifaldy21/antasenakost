import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser, RequirePerm } from '../auth/decorators';
import {
  TicketMaintenanceDto,
  TicketNoteDto,
  TicketQueryDto,
  TicketSummaryQueryDto,
  UpdateTicketDto,
} from './tickets.dto';
import { TicketsService } from './tickets.service';

/**
 * Keluhan untuk pengelola (S8-02, S8-04). Melihat: semua properti dalam cakupan (Owner = mode lihat,
 * FR-M12-09). Mengubah: izin `ticket.handle` di properti tiket.
 */
@ApiTags('tickets')
@Controller('tickets')
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: TicketQueryDto) {
    return this.tickets.list(user, q);
  }

  /** KPI & 5 tiket aktif teratas (halaman keluhan dan dashboard). Harus di atas `:id`. */
  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query() q: TicketSummaryQueryDto) {
    return this.tickets.summary(user, q.property);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.get(user, id);
  }

  @Patch(':id')
  @RequirePerm('ticket.handle')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTicketDto,
    @Req() req: Request,
  ) {
    return this.tickets.update(user, id, dto, req.ip);
  }

  @Post(':id/updates')
  @HttpCode(200)
  @RequirePerm('ticket.handle')
  note(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TicketNoteDto,
    @Req() req: Request,
  ) {
    return this.tickets.addNote(user, id, dto, req.ip);
  }

  /** FR-M12-10: kamar tiket → Maintenance (alasan otomatis berisi nomor tiket). */
  @Post(':id/maintenance')
  @HttpCode(200)
  @RequirePerm('ticket.handle', 'room.status')
  maintenance(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TicketMaintenanceDto,
    @Req() req: Request,
  ) {
    return this.tickets.markMaintenance(user, id, dto, req.ip);
  }

  @Get(':id/attachments/:fileId/url')
  attachment(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ) {
    return this.tickets.attachmentUrl(user, id, fileId);
  }
}
