import { Injectable } from '@nestjs/common';
import { ConfigService } from '../../config/config.service.js';
import { RedisService } from './redis.service.js';

const KEY_PREFIX = 'revoked:sid:';
/** Added to the lifetime of an access token, for clock differences. */
const MARGIN_SECONDS = 60;

const keyOf = (sessionId: string) => `${KEY_PREFIX}${sessionId}`;

/**
 * Sessions whose access tokens must stop working at once. An entry only has to
 * outlive the longest access token, so the list stays tiny.
 * Limit: Redis may lose about one second of writes on a crash.
 */
@Injectable()
export class SessionDenylist {
  private readonly ttlSeconds: number;

  constructor(
    private readonly redis: RedisService,
    config: ConfigService,
  ) {
    this.ttlSeconds = config.values.ACCESS_TOKEN_TTL_MIN * 60 + MARGIN_SECONDS;
  }

  async deny(sessionId: string): Promise<void> {
    await this.redis.client.set(keyOf(sessionId), '1', 'EX', this.ttlSeconds);
  }

  async denyMany(sessionIds: readonly string[]): Promise<void> {
    if (sessionIds.length === 0) return;
    const pipeline = this.redis.client.multi();
    for (const id of sessionIds) {
      pipeline.set(keyOf(id), '1', 'EX', this.ttlSeconds);
    }
    const results = await pipeline.exec();
    // A failed command does not reject exec(): fail closed instead of ignoring it.
    if (results === null || results.some(([error]) => error !== null)) {
      throw new Error('Could not add the sessions to the denylist');
    }
  }

  async isDenied(sessionId: string): Promise<boolean> {
    return (await this.redis.client.exists(keyOf(sessionId))) === 1;
  }
}
