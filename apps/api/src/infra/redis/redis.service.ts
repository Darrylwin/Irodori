import {
  Injectable,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { Redis } from 'ioredis';
import { PinoLogger } from 'nestjs-pino';
import { ConfigService } from '../../config/config.service.js';

const REDIS_TIMEOUT_MS = 5_000;

@Injectable()
export class RedisService implements OnModuleInit, OnApplicationShutdown {
  readonly client: Redis;

  constructor(
    config: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(RedisService.name);
    this.client = new Redis(config.values.REDIS_URL, {
      connectTimeout: REDIS_TIMEOUT_MS,
      commandTimeout: REDIS_TIMEOUT_MS,
      maxRetriesPerRequest: 1,
    });
    // Without a listener ioredis would throw on connection errors.
    this.client.on('error', (err: Error) => {
      this.logger.error({ err }, 'Redis connection error');
    });
  }

  async onModuleInit(): Promise<void> {
    await this.client.ping();
  }

  /**
   * Closed in the last shutdown phase: the journal drains its streams in
   * beforeApplicationShutdown, which runs before this hook.
   */
  async onApplicationShutdown(): Promise<void> {
    await this.client.quit();
  }
}
