import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service.js';
import { FixedWindowLimiter } from './redis/fixed-window-limiter.js';
import { RedisService } from './redis/redis.service.js';
import { RoomScripts } from './redis/room-scripts.js';
import { SessionDenylist } from './redis/session-denylist.js';

@Global()
@Module({
  providers: [
    PrismaService,
    RedisService,
    FixedWindowLimiter,
    SessionDenylist,
    RoomScripts,
  ],
  exports: [
    PrismaService,
    RedisService,
    FixedWindowLimiter,
    SessionDenylist,
    RoomScripts,
  ],
})
export class InfraModule {}
