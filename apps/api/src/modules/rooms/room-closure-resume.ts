import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '../../config/config.service.js';
import { RedisRunGuard } from '../journal/redis-run-guard.js';
import { RoomLifecycleService } from './room-lifecycle.service.js';

/**
 * At startup, after the Redis restart guard (which can bring the live state
 * back), finishes the closings that a stop or a crash interrupted.
 */
@Injectable()
export class RoomClosureResume implements OnApplicationBootstrap {
  constructor(
    private readonly config: ConfigService,
    private readonly guard: RedisRunGuard,
    private readonly lifecycle: RoomLifecycleService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.values.JOURNAL_ENABLED) return;
    await this.guard.serialized();
    await this.lifecycle.resumeInterrupted();
  }
}
