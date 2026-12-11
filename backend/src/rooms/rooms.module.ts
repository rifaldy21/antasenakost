import { Module } from '@nestjs/common';
import { PropertiesModule } from '../properties/properties.module';
import {
  PropertyRoomsController,
  RoomsController,
  RoomTypesController,
} from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  imports: [PropertiesModule],
  controllers: [RoomTypesController, PropertyRoomsController, RoomsController],
  providers: [RoomsService],
  exports: [RoomsService],
})
export class RoomsModule {}
