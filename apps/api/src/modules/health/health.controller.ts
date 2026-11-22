import { Controller, Get, HttpCode, Inject, Res } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { RATE_LIMITER, RateLimiter } from '../../common/rate-limit/rate-limiter';
import { SQL_CLIENT, type SqlClient } from '../../database/database.module';
import { Public } from '../../common/security/auth.decorators';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
    @Inject(SQL_CLIENT) private readonly sql: SqlClient,
  ) {}

  @Get()
  @HttpCode(200)
  @ApiOkResponse({ description: 'The API process is running.' })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOkResponse({ description: 'Dependencies are reachable.' })
  @ApiServiceUnavailableResponse({ description: 'A dependency is unavailable.' })
  async ready(
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ status: 'ok' | 'degraded'; checks: Record<string, boolean> }> {
    const checks: Record<string, boolean> = {
      database: await this.sql`select 1`.then(() => true).catch(() => false),
      rateLimiter: await this.limiter.ping().catch(() => false),
    };
    const healthy = Object.values(checks).every(Boolean);
    res.status(healthy ? 200 : 503);
    return { status: healthy ? 'ok' : 'degraded', checks };
  }
}
