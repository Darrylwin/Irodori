import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RedisService } from '../../infra/redis/redis.service.js';
import { RebuildService } from './rebuild.service.js';

/** Global key: the run id of the Redis process that the live states belong to. */
export const RUN_ID_KEY = 'irodori:redis_run_id';

const RUN_ID_LINE = /^run_id:([0-9a-f]+)\r?$/m;

/** Extracts the run id from the text of INFO server. */
export function parseRunId(info: string): string {
  const runId = RUN_ID_LINE.exec(info)?.[1];
  if (runId === undefined) {
    throw new Error('INFO server holds no run_id');
  }
  return runId;
}

export type RestartCheck = 'unchanged' | 'recovered';

/**
 * Detects that Redis restarted (its run id changed) and recovers every ACTIVE
 * room: a restart can lose the tail of the journal, and a lost tail that
 * leaves seq above persisted_seq would make the server reuse seqs that clients
 * already saw under the same epoch. The new epoch makes them resynchronise.
 * The new run id is written last, and only when every room was recovered.
 */
@Injectable()
export class RedisRunGuard {
  private chain: Promise<unknown> = Promise.resolve();

  private readonly onReady = (): void => {
    this.serialized().catch((err: unknown) => {
      this.logger.error({ err }, 'The check after a Redis reconnection failed');
    });
  };

  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly rebuild: RebuildService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(RedisRunGuard.name);
  }

  /**
   * Checks once (a failure stops the startup), then again at every
   * reconnection of ioredis. The first `ready` already happened.
   */
  async start(): Promise<void> {
    await this.serialized();
    this.redis.client.on('ready', this.onReady);
  }

  stop(): void {
    this.redis.client.off('ready', this.onReady);
  }

  /** One check at a time: a reconnection during a recovery waits for it. */
  serialized(): Promise<RestartCheck> {
    const run = this.chain.then(() => this.check());
    this.chain = run.catch(() => undefined);
    return run;
  }

  async check(): Promise<RestartCheck> {
    const client = this.redis.client;
    const runId = parseRunId(await client.info('server'));
    if ((await client.get(RUN_ID_KEY)) === runId) return 'unchanged';

    const rooms = await this.prisma.room.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true },
    });
    let failed = 0;
    for (const { id } of rooms) {
      try {
        const outcome = await this.rebuild.recoverRoom(id);
        this.logger.info({ roomId: id, outcome }, 'Room recovered');
      } catch (err) {
        failed += 1;
        this.logger.error({ err, roomId: id }, 'Could not recover a room');
      }
    }
    if (failed > 0) {
      throw new Error(`Redis restart recovery failed for ${failed} room(s)`);
    }
    await client.set(RUN_ID_KEY, runId);
    return 'recovered';
  }
}
