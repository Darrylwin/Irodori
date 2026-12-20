import { Injectable } from '@nestjs/common';
import { ConfigService } from '../../config/config.service.js';
import { execValues } from '../../infra/redis/exec-results.js';
import { RedisService } from '../../infra/redis/redis.service.js';
import { roomKeys } from '../../infra/redis/room-keys.js';

/**
 * Who is connected to a room. A ZSET holds the connected participants with the
 * instant their presence expires, so a process that dies leaves nothing that
 * lasts: an entry that nobody refreshes stops counting after PRESENCE_TTL_MS.
 * The absence of a participant (no connection at all) is noted in a hash.
 */
@Injectable()
export class PresenceService {
  constructor(
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  /** A connection of the participant joined the room: present, and no longer absent. */
  async connect(roomId: string, participantId: string): Promise<void> {
    const keys = roomKeys(roomId);
    execValues(
      await this.redis.client
        .multi()
        .zadd(keys.presence, this.expiry(), participantId)
        .hdel(keys.absent, participantId)
        .exec(),
      'Presence connect',
    );
  }

  /** Extends the presence of the participants that are still connected. */
  async refresh(
    roomId: string,
    participantIds: readonly string[],
  ): Promise<void> {
    if (participantIds.length === 0) return;
    const keys = roomKeys(roomId);
    const expiry = this.expiry();
    const transaction = this.redis.client.multi();
    for (const id of participantIds) {
      transaction.zadd(keys.presence, expiry, id);
    }
    execValues(await transaction.exec(), 'Presence refresh');
  }

  /**
   * The last connection of the participant is gone. The start of the absence
   * is noted once: a second call keeps the first instant.
   */
  async disconnect(roomId: string, participantId: string): Promise<void> {
    const keys = roomKeys(roomId);
    execValues(
      await this.redis.client
        .multi()
        .zrem(keys.presence, participantId)
        .hsetnx(keys.absent, participantId, Date.now())
        .exec(),
      'Presence disconnect',
    );
  }

  /** The participants whose presence has not expired. */
  list(roomId: string): Promise<string[]> {
    return this.redis.client.zrangebyscore(
      roomKeys(roomId).presence,
      `(${Date.now()}`,
      '+inf',
    );
  }

  private expiry(): number {
    return Date.now() + this.config.values.PRESENCE_TTL_MS;
  }
}
