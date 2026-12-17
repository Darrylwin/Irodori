import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service.js';

@Injectable()
export class FixedWindowLimiter {
  constructor(private readonly redis: RedisService) {}

  /**
   * Counts one hit and tells whether it is within the limit.
   * INCR and EXPIRE NX run in one transaction: a crash cannot leave a counter
   * without expiry, which would block the key forever.
   */
  async hit(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<boolean> {
    const results = await this.redis.client
      .multi()
      .incr(key)
      .expire(key, windowSeconds, 'NX')
      .exec();
    const count = results?.[0]?.[1];
    if (typeof count !== 'number') {
      throw new Error(`Unexpected Redis reply while counting ${key}`);
    }
    return count <= limit;
  }
}
