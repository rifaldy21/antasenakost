import {
  Body,
  Controller,
  Delete,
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
  AssignRoomTypeDto,
  ChangeStatusDto,
  CreateRoomsDto,
  CreateRoomTypeDto,
  DeleteRoomsDto,
  PriceChangeDto,
  RoomTypeQueryDto,
  UpdateRoomDto,
  UpdateRoomTypeDto,
} from './rooms.dto';
import { RoomsService } from './rooms.service';
import { RequireView } from '../auth/view-access';

@ApiTags('rooms')
@Controller('room-types')
export class RoomTypesController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  @RequireView('rooms')
  list(@CurrentUser() user: AuthUser, @Query() q: RoomTypeQueryDto) {
    return this.rooms.roomTypes(user, q.property);
  }

  @Post()
  @RequirePerm('property.manage')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateRoomTypeDto,
    @Req() req: Request,
  ) {
    return this.rooms.createRoomType(user, dto, req.ip);
  }

  @Patch(':id')
  @RequirePerm('property.manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoomTypeDto,
    @Req() req: Request,
  ) {
    return this.rooms.updateRoomType(user, id, dto, req.ip);
  }

  /** Pindahkan kamar yang sudah ada ke tipe ini. Harga kamar tidak berubah (pakai perubahan harga). */
  @Post(':id/rooms')
  @HttpCode(200)
  @RequirePerm('room.create')
  assign(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignRoomTypeDto,
    @Req() req: Request,
  ) {
    return this.rooms.assignRoomType(user, id, dto, req.ip);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePerm('property.manage')
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    await this.rooms.deleteRoomType(user, id, req.ip);
  }
}

@ApiTags('rooms')
@Controller('properties/:propertyId/rooms')
export class PropertyRoomsController {
  constructor(private readonly rooms: RoomsService) {}

  /** Denah: semua kamar properti beserta penghuni dan transisi status yang valid (S2-05). */
  @Get()
  @RequireView('rooms')
  list(
    @CurrentUser() user: AuthUser,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
  ) {
    return this.rooms.listByProperty(user, propertyId);
  }

  /** Hapus permanen kamar yang belum pernah dipakai, mis. sebelum mengurangi jumlah lantai. */
  @Post('delete')
  @HttpCode(200)
  @RequirePerm('property.manage')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
    @Body() dto: DeleteRoomsDto,
    @Req() req: Request,
  ) {
    return this.rooms.deleteRooms(user, propertyId, dto, req.ip);
  }
}

@ApiTags('rooms')
@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get(':id')
  @RequireView('rooms')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.rooms.get(user, id);
  }

  /** Pengaturan kamar: fasilitas, foto, tipe, luas, meter listrik. */
  @Patch(':id')
  @RequirePerm('room.create')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoomDto,
    @Req() req: Request,
  ) {
    return this.rooms.updateDetails(user, id, dto, req.ip);
  }

  /** Satu kamar atau banyak sekaligus (S2-07). */
  @Post()
  @RequirePerm('room.create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateRoomsDto,
    @Req() req: Request,
  ) {
    return this.rooms.create(user, dto, req.ip);
  }

  @Post(':id/status')
  @HttpCode(200)
  @RequirePerm('room.status')
  changeStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeStatusDto,
    @Req() req: Request,
  ) {
    return this.rooms.changeStatus(user, id, dto, req.ip);
  }

  /** Owner: langsung tersimpan. Peran lain: diajukan ke Owner (S2-08). */
  @Post(':id/price-changes')
  @RequirePerm('room.price')
  priceChange(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PriceChangeDto,
    @Req() req: Request,
  ) {
    return this.rooms.requestPriceChange(user, id, dto, req.ip);
  }
}
