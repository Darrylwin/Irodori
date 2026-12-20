import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AllExceptionsFilter } from './common/error.filter.js';
import { ConfigModule } from './config/config.module.js';
import { ConfigService } from './config/config.service.js';
import { InfraModule } from './infra/infra.module.js';
import { JwtAuthGuard } from './modules/auth/jwt-auth.guard.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { EngineModule } from './modules/engine/engine.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { PuzzlesModule } from './modules/puzzles/puzzles.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { stdTimeFunctions } from 'pino';
import {
  levelForStatus,
  serializeRequest,
  serializeResponse,
} from './common/logging.js';
import { RoomsModule } from './modules/rooms/rooms.module.js';
import { JournalModule } from './modules/journal/journal.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';
import { JobsModule } from './modules/jobs/jobs.module.js';

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        pinoHttp: {
          level: config.values.LOG_LEVEL,
          // One readable line per request: no pid or hostname, ISO time.
          base: null,
          timestamp: stdTimeFunctions.isoTime,
          genReqId: () => randomUUID(),
          serializers: { req: serializeRequest, res: serializeResponse },
          customLogLevel: (_req, res, err) =>
            levelForStatus(res.statusCode, err),
          autoLogging: {
            ignore: (req) => req.url?.startsWith('/health') ?? false,
          },
        },
      }),
    }),
    // Global limit : 120 requests per minute and per IP.
    // Routes that need a stricter limit override it with @Throttle.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [{ ttl: 60_000, limit: 120 }],
        skipIf: () => !config.values.RATE_LIMIT_ENABLED,
      }),
    }),
    InfraModule,
    AuthModule,
    UsersModule,
    PuzzlesModule,
    EngineModule,
    RoomsModule,
    JournalModule,
    RealtimeModule,
    JobsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Order matters: flooding is counted before authentication is checked.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
