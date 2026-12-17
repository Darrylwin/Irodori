import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { withTimeout } from '../../common/timeout.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RedisService } from '../../infra/redis/redis.service.js';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/auth-mode.js';

const READY_TIMEOUT_MS = 2_000;

@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(HealthController.name);
  }

  /** Liveness: the process answers. */
  @Get()
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** Readiness: PostgreSQL and Redis both answer within the delay. */
  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response) {
    const [db, cache] = await Promise.allSettled([
      withTimeout(
        this.prisma.$queryRaw`SELECT 1`,
        READY_TIMEOUT_MS,
        'postgres',
      ),
      withTimeout(this.redis.client.ping(), READY_TIMEOUT_MS, 'redis'),
    ]);

    if (db.status === 'rejected') {
      this.logger.warn({ err: db.reason }, 'Readiness: postgres is down');
    }
    if (cache.status === 'rejected') {
      this.logger.warn({ err: cache.reason }, 'Readiness: redis is down');
    }

    const ok = db.status === 'fulfilled' && cache.status === 'fulfilled';
    if (!ok) res.status(503);
    return {
      status: ok ? 'ok' : 'unavailable',
      postgres: db.status === 'fulfilled' ? 'up' : 'down',
      redis: cache.status === 'fulfilled' ? 'up' : 'down',
    };
  }
}
