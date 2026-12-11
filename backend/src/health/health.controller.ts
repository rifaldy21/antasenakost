import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Public } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

/** Versi dari package.json (proses dijalankan dari folder backend / /app). */
const VERSION = (() => {
  try {
    return (
      (
        JSON.parse(
          readFileSync(join(process.cwd(), 'package.json'), 'utf8'),
        ) as { version?: string }
      ).version ?? 'unknown'
    );
  } catch {
    return 'unknown';
  }
})();

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Dipakai load balancer & monitoring. 503 bila database tidak terjangkau. */
  @Get()
  @ApiOkResponse({ description: 'Layanan dan database sehat' })
  async check(@Res({ passthrough: true }) res: Response) {
    const started = Date.now();
    let database: 'up' | 'down' = 'up';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return {
      status: database === 'up' ? 'ok' : 'degraded',
      database,
      latencyMs: Date.now() - started,
      version: VERSION,
      time: new Date().toISOString(),
    };
  }
}
