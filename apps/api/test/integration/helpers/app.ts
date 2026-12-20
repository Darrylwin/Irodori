import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Redis } from 'ioredis';
import { AppModule } from '../../../src/app.module.js';
import { configureApp } from '../../../src/app.setup.js';
import { PrismaService } from '../../../src/infra/prisma/prisma.service.js';
import { RedisService } from '../../../src/infra/redis/redis.service.js';
import { NestExpressApplication } from '@nestjs/platform-express';

export const TEST_JWT_SECRET = 'integration-test-secret-of-at-least-32-chars';

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  redis: Redis;
  close(): Promise<void>;
}

/**
 * The real application, wired to a real PostgreSQL and a real Redis (logical database 15).
 * The journal workers (Redis restart guard and flush loop) are off unless
 * `journal` is true, and the bot and periodic jobs are off unless `jobs` is
 * true: the tests that need them drive them by hand, so that their assertions
 * never race with a loop.
 */
export async function startTestApp(
  databaseUrl: string,
  options: { rateLimit: boolean; journal?: boolean; jobs?: boolean },
): Promise<TestApp> {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    REDIS_URL: `${process.env.REDIS_URL ?? 'redis://localhost:6379'}/15`,
    JWT_SECRET: TEST_JWT_SECRET,
    LOG_LEVEL: 'silent',
    RATE_LIMIT_ENABLED: String(options.rateLimit),
    JOURNAL_ENABLED: String(options.journal ?? false),
    JOBS_ENABLED: String(options.jobs ?? false),
    TRUST_PROXY: '1',
  });

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  configureApp(app);
  await app.init();

  const redis = app.get(RedisService).client;
  await redis.flushdb();

  return {
    app,
    prisma: app.get(PrismaService),
    redis,
    close: () => app.close(),
  };
}
