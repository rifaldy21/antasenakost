import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators';
import { PublicService } from './public.service';

/** Endpoint tanpa login untuk calon penghuni (halaman /kost). */
@ApiTags('public')
@Public()
// Terbuka tanpa login: batasi 120 request/menit per IP agar tidak bisa dibanjiri.
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('public')
export class PublicController {
  constructor(private readonly publicService: PublicService) {}

  /** Properti, tipe kamar, dan ketersediaan kamar — tanpa harga. */
  @Get('properties')
  @Header('Cache-Control', 'public, max-age=60')
  catalog() {
    return this.publicService.catalog();
  }
}
