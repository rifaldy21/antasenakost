import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { RoomsModule } from '../rooms/rooms.module';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

/** Keluhan / laporan kerusakan (Sprint 8). Endpoint penghuni ada di PortalController. */
@Module({
  imports: [FilesModule, RoomsModule],
  controllers: [TicketsController],
  providers: [TicketsService],
  exports: [TicketsService],
})
export class TicketsModule {}
