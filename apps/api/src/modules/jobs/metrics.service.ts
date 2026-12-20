import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { execValues } from '../../infra/redis/exec-results.js';
import { RedisService } from '../../infra/redis/redis.service.js';
import { ACTIVE_ROOMS_KEY, roomKeys } from '../../infra/redis/room-keys.js';

export interface MetricsSample {
  /** Rooms of the active set. */
  rooms: number;
  /** Participants with a live connection. */
  connected: number;
  /** Events still in the streams: what the flush has not copied to PostgreSQL yet. */
  streamBacklog: number;
  /** Null for the first sample, which has nothing to compare with. */
  eventsPerSecond: number | null;
}

const COMMANDS_PER_ROOM = 3;

function count(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

/**
 * Samples the live state and writes one line of log. No endpoint and no
 * dependency (ADR 025).
 * ASSUMPTION: events per second is the growth of the sum of the seq of the
 * active rooms between two samples. A room that closes or is rebuilt between
 * two samples makes it approximate, and a negative variation counts as zero.
 */
@Injectable()
export class MetricsService {
  private previous: { at: number; seqTotal: number } | undefined;

  constructor(
    private readonly redis: RedisService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(MetricsService.name);
  }

  async sample(now: number = Date.now()): Promise<MetricsSample> {
    const roomIds = await this.redis.client.smembers(ACTIVE_ROOMS_KEY);
    let seqTotal = 0;
    let connected = 0;
    let streamBacklog = 0;

    if (roomIds.length > 0) {
      const transaction = this.redis.client.multi();
      for (const roomId of roomIds) {
        const keys = roomKeys(roomId);
        transaction.hget(keys.meta, 'seq');
        transaction.zcount(keys.presence, `(${now}`, '+inf');
        transaction.xlen(keys.events);
      }
      const values = execValues(await transaction.exec(), 'Metrics sample');
      roomIds.forEach((_, index) => {
        const offset = index * COMMANDS_PER_ROOM;
        seqTotal += count(values[offset]);
        connected += count(values[offset + 1]);
        streamBacklog += count(values[offset + 2]);
      });
    }

    const previous = this.previous;
    this.previous = { at: now, seqTotal };
    const elapsedSeconds =
      previous === undefined ? 0 : (now - previous.at) / 1000;
    const eventsPerSecond =
      previous === undefined || elapsedSeconds <= 0
        ? null
        : Math.max(seqTotal - previous.seqTotal, 0) / elapsedSeconds;

    const sample: MetricsSample = {
      rooms: roomIds.length,
      connected,
      streamBacklog,
      eventsPerSecond,
    };
    this.logger.info(sample, 'Metrics');
    return sample;
  }
}
