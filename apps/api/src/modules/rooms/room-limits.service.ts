import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors.js';
import { ConfigService } from '../../config/config.service.js';
import {
  FixedWindowLimiter,
  type WindowState,
} from '../../infra/redis/fixed-window-limiter.js';

const CREATE_LIMIT = 10;
const CREATE_WINDOW_S = 3_600;
const JOIN_LIMIT = 10;
const JOIN_WINDOW_S = 60;
const CODE_FAIL_LIMIT = 5;
const CODE_LOCK_S = 300;

/**
 * Per user limits of the room routes (the per address limits are the throttler
 * decorators of the controllers). All of them follow RATE_LIMIT_ENABLED.
 */
@Injectable()
export class RoomLimits {
  constructor(
    private readonly limiter: FixedWindowLimiter,
    private readonly config: ConfigService,
  ) {}

  assertCanCreate(userId: string): Promise<void> {
    return this.consume(
      `rl:room:create:${userId}`,
      CREATE_LIMIT,
      CREATE_WINDOW_S,
    );
  }

  assertCanJoin(userId: string): Promise<void> {
    return this.consume(`rl:room:join:${userId}`, JOIN_LIMIT, JOIN_WINDOW_S);
  }

  /** 5 consecutive wrong codes lock the user for 5 minutes. */
  async assertCodeAllowed(userId: string): Promise<void> {
    if (!this.enabled) return;
    const state = await this.limiter.peek(this.codeKey(userId));
    if (state.count >= CODE_FAIL_LIMIT) throw this.tooMany(state);
  }

  async recordCodeFailure(userId: string): Promise<void> {
    if (!this.enabled) return;
    await this.limiter.hit(this.codeKey(userId), CODE_FAIL_LIMIT, CODE_LOCK_S);
  }

  async clearCodeFailures(userId: string): Promise<void> {
    if (!this.enabled) return;
    await this.limiter.reset(this.codeKey(userId));
  }

  private get enabled(): boolean {
    return this.config.values.RATE_LIMIT_ENABLED;
  }

  private codeKey(userId: string): string {
    return `rl:codefail:${userId}`;
  }

  private async consume(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<void> {
    if (!this.enabled) return;
    if (await this.limiter.hit(key, limit, windowSeconds)) return;
    throw this.tooMany(await this.limiter.peek(key));
  }

  private tooMany(state: WindowState): AppError {
    return new AppError('RATE_LIMITED', 'Too many attempts, try again later', {
      retryAfterSeconds: Math.max(state.retryAfterSeconds, 1),
    });
  }
}
