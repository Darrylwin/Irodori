import {
  type BeforeApplicationShutdown,
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '../../config/config.service.js';
import { JournalFlusher } from './journal-flusher.js';
import { RedisRunGuard } from './redis-run-guard.js';

/**
 * Startup: the Redis restart guard first (a failure stops the process), then
 * the flush loop. Shutdown: the loop stops, then every room is drained, then
 * Prisma and Redis close (their hooks run in the last phase).
 */
@Injectable()
export class JournalLifecycle
  implements OnApplicationBootstrap, OnModuleDestroy, BeforeApplicationShutdown
{
  constructor(
    private readonly config: ConfigService,
    private readonly guard: RedisRunGuard,
    private readonly flusher: JournalFlusher,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.values.JOURNAL_ENABLED) return;
    await this.guard.start();
    this.flusher.start();
  }

  async onModuleDestroy(): Promise<void> {
    this.guard.stop();
    await this.flusher.stop();
  }

  async beforeApplicationShutdown(): Promise<void> {
    if (!this.config.values.JOURNAL_ENABLED) return;
    await this.flusher.drainAll();
  }
}
