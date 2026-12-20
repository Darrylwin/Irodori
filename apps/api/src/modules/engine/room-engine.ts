import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppError } from '../../common/errors.js';
import type { CellWrite } from '../../common/script-replies.js';
import { ConfigService } from '../../config/config.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { execValues } from '../../infra/redis/exec-results.js';
import { RedisService } from '../../infra/redis/redis.service.js';
import {
  ACTIVE_ROOMS_KEY,
  PERSIST_GROUP,
  roomKeys,
} from '../../infra/redis/room-keys.js';
import { RoomScripts } from '../../infra/redis/room-scripts.js';
import {
  type AppendableEventType,
  type ClosingStatus,
  type EventDto,
  parseStoredEvent,
  type StoredEvent,
  toEventDto,
} from '../../protocol/events.js';
import { EventBus } from './event-bus.js';
import { RoomQueue } from './room-queue.js';
import { rejectionToError } from './script-rejection.js';
import { parseStreamEntry } from './stream-entry.js';

export interface ActivateArgs {
  roomId: string;
  puzzleId: string;
  width: number;
  height: number;
  colorCount: number;
  paintableCells: number;
  /** Target grid in the grid codec: width * height characters. */
  targetGrid: string;
}

export interface PaintCommand {
  opId: string;
  actionId: string;
  cells: CellWrite[];
}

export interface UndoCommand {
  opId: string;
}

export type PaintResult =
  | {
      kind: 'applied';
      seq: number;
      epoch: number;
      correct: number;
      event: EventDto;
    }
  | { kind: 'noop' }
  | { kind: 'duplicate'; seq: number | null };

export type UndoResult =
  | {
      kind: 'applied';
      seq: number;
      epoch: number;
      correct: number;
      restored: number;
      event: EventDto;
    }
  | { kind: 'duplicate'; seq: number; restored: number };

export interface AppendResult {
  seq: number;
  epoch: number;
  event: EventDto;
}

export interface EngineSnapshot {
  roomId: string;
  puzzleId: string;
  status: ClosingStatus | 'ACTIVE';
  seq: number;
  epoch: number;
  width: number;
  height: number;
  colorCount: number;
  paintableCells: number;
  correctCells: number;
  /** Painted grid in the grid codec. */
  grid: string;
}

/** The live state of a room as the journal gives it back. */
export interface RebuiltState {
  puzzleId: string;
  status: ClosingStatus | 'ACTIVE';
  width: number;
  height: number;
  colorCount: number;
  paintableCells: number;
  targetGrid: string;
  grid: string;
  cellSeq: Uint32Array;
  correct: number;
}

export interface RecoveryInput {
  /** The new epoch, already stored in PostgreSQL. */
  epoch: number;
  /** Highest seq that PostgreSQL holds for the room. */
  persistedSeq: number;
  /** Reads the journal. Called only when the live state cannot be trusted. */
  rebuild: () => Promise<RebuiltState>;
}

export type RecoveryOutcome = 'kept' | 'rebuilt';

const CELL_SEQ_BYTES = 4;

function cellSeqBuffer(cellSeq: Uint32Array): Buffer {
  const buffer = Buffer.alloc(cellSeq.length * CELL_SEQ_BYTES);
  cellSeq.forEach((seq, index) => {
    buffer.writeUInt32BE(seq, index * CELL_SEQ_BYTES);
  });
  return buffer;
}

const metaSchema = z.object({
  status: z.enum(['ACTIVE', 'COMPLETED', 'ENDED', 'EXPIRED']),
  seq: z.coerce.number().int(),
  epoch: z.coerce.number().int(),
  correct: z.coerce.number().int(),
  width: z.coerce.number().int(),
  height: z.coerce.number().int(),
  colorCount: z.coerce.number().int(),
  paintable: z.coerce.number().int(),
  puzzleId: z.string(),
});

function assertContiguous(afterSeq: number, events: readonly StoredEvent[]) {
  events.forEach((event, index) => {
    const expected = afterSeq + 1 + index;
    if (event.seq !== expected) {
      throw new Error(
        `Journal gap: expected the event ${expected} but found ${event.seq}`,
      );
    }
  });
}

/**
 * The only module that reads and writes the live state of a room in Redis.
 * Every write goes through the queue of its room, then through one atomic
 * script, then is published on the bus in the same task: the order of seq, of
 * the stream and of the broadcast are therefore the same.
 */
@Injectable()
export class RoomEngine {
  constructor(
    private readonly scripts: RoomScripts,
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly queue: RoomQueue,
    private readonly bus: EventBus,
    private readonly config: ConfigService,
  ) {}

  /**
   * Puts a new room in Redis. Idempotent: a room that already exists is left
   * untouched (a second call never erases a painted grid), only the consumer
   * group of its stream is made sure of.
   */
  async activate(args: ActivateArgs): Promise<void> {
    const cellCount = args.width * args.height;
    if (args.targetGrid.length !== cellCount) {
      throw new Error(
        `The target grid has ${args.targetGrid.length} cells, expected ${cellCount}`,
      );
    }
    await this.queue.run(args.roomId, async () => {
      const keys = roomKeys(args.roomId);
      const client = this.redis.client;
      if ((await client.exists(keys.meta)) === 0) {
        execValues(
          await client
            .multi()
            .hset(keys.meta, {
              status: 'ACTIVE',
              seq: 0,
              epoch: 0,
              correct: 0,
              width: args.width,
              height: args.height,
              colorCount: args.colorCount,
              paintable: args.paintableCells,
              puzzleId: args.puzzleId,
              lastActivityMs: Date.now(),
            })
            .set(keys.grid, '0'.repeat(cellCount))
            .set(keys.target, args.targetGrid)
            .sadd(ACTIVE_ROOMS_KEY, args.roomId)
            .exec(),
          'Room activation',
        );
      }
      await this.ensureConsumerGroup(keys.events);
    });
  }

  async paint(
    roomId: string,
    participantId: string,
    command: PaintCommand,
  ): Promise<PaintResult> {
    const { MAX_BATCH_CELLS } = this.config.values;
    if (command.cells.length === 0 || command.cells.length > MAX_BATCH_CELLS) {
      throw new AppError(
        'VALIDATION_FAILED',
        `A batch holds 1 to ${MAX_BATCH_CELLS} cells`,
      );
    }
    const { UNDO_STACK_SIZE, ACTION_LEDGER_TTL_S, OP_DEDUPE_TTL_S } =
      this.config.values;

    return this.queue.run(roomId, async (): Promise<PaintResult> => {
      const nowMs = Date.now();
      const outcome = await this.scripts.paint(roomId, participantId, {
        opId: command.opId,
        actionId: command.actionId,
        nowMs,
        cells: command.cells,
        undoStackSize: UNDO_STACK_SIZE,
        ledgerTtlS: ACTION_LEDGER_TTL_S,
        opTtlS: OP_DEDUPE_TTL_S,
      });
      switch (outcome.kind) {
        case 'rejected':
          throw rejectionToError(outcome.code);
        case 'duplicate':
          return { kind: 'duplicate', seq: outcome.seq };
        case 'noop':
          return { kind: 'noop' };
        case 'applied': {
          const event = toEventDto({
            seq: outcome.seq,
            epoch: outcome.epoch,
            type: 'CELLS_PAINTED',
            participantId,
            actionId: command.actionId,
            occurredAt: nowMs,
            payload: { cells: outcome.cells },
          });
          this.bus.publish({ roomId, event });
          return {
            kind: 'applied',
            seq: outcome.seq,
            epoch: outcome.epoch,
            correct: outcome.correct,
            event,
          };
        }
      }
    });
  }

  async undo(
    roomId: string,
    participantId: string,
    command: UndoCommand,
  ): Promise<UndoResult> {
    const { OP_DEDUPE_TTL_S } = this.config.values;

    return this.queue.run(roomId, async (): Promise<UndoResult> => {
      const nowMs = Date.now();
      const outcome = await this.scripts.undo(roomId, participantId, {
        opId: command.opId,
        nowMs,
        opTtlS: OP_DEDUPE_TTL_S,
      });
      switch (outcome.kind) {
        case 'rejected':
          throw rejectionToError(outcome.code);
        case 'duplicate':
          return {
            kind: 'duplicate',
            seq: outcome.seq,
            restored: outcome.restored,
          };
        case 'applied': {
          const event = toEventDto({
            seq: outcome.seq,
            epoch: outcome.epoch,
            type: 'ACTION_UNDONE',
            participantId,
            actionId: outcome.actionId,
            occurredAt: nowMs,
            payload: { cells: outcome.cells },
          });
          this.bus.publish({ roomId, event });
          return {
            kind: 'applied',
            seq: outcome.seq,
            epoch: outcome.epoch,
            correct: outcome.correct,
            restored: outcome.restored,
            event,
          };
        }
      }
    });
  }

  /**
   * Appends an event that does not change the grid (members, host, bot, end of
   * the room). With `newStatus` the room leaves ACTIVE in the same atomic step,
   * so no painting can follow the closing event. Goes through the queue too.
   */
  async append(
    roomId: string,
    type: AppendableEventType,
    participantId: string | null,
    payload: Record<string, unknown>,
    options?: { newStatus?: ClosingStatus },
  ): Promise<AppendResult> {
    return this.queue.run(roomId, async (): Promise<AppendResult> => {
      const nowMs = Date.now();
      const outcome = await this.scripts.append(roomId, participantId, {
        type,
        payload,
        nowMs,
        ...(options?.newStatus === undefined
          ? {}
          : { newStatus: options.newStatus }),
      });
      if (outcome.kind === 'rejected') throw rejectionToError(outcome.code);

      const event = toEventDto({
        seq: outcome.seq,
        epoch: outcome.epoch,
        type,
        participantId,
        actionId: null,
        occurredAt: nowMs,
        payload: outcome.payload,
      });
      this.bus.publish({ roomId, event });
      return { seq: outcome.seq, epoch: outcome.epoch, event };
    });
  }

  /**
   * State of a room at one instant (one Redis transaction). It is not queued:
   * an event whose script already ran may not be published yet, so a reader
   * must ignore any event with seq <= snapshot.seq that it receives afterwards.
   */
  async snapshot(roomId: string): Promise<EngineSnapshot> {
    const keys = roomKeys(roomId);
    const [metaRaw, gridRaw] = execValues(
      await this.redis.client.multi().hgetall(keys.meta).get(keys.grid).exec(),
      'Room snapshot',
    );
    if (
      typeof metaRaw !== 'object' ||
      metaRaw === null ||
      Object.keys(metaRaw).length === 0 ||
      typeof gridRaw !== 'string'
    ) {
      throw new AppError('NOT_FOUND', 'The room is not in the live state');
    }
    const meta = metaSchema.parse(metaRaw);
    return {
      roomId,
      puzzleId: meta.puzzleId,
      status: meta.status,
      seq: meta.seq,
      epoch: meta.epoch,
      width: meta.width,
      height: meta.height,
      colorCount: meta.colorCount,
      paintableCells: meta.paintable,
      correctCells: meta.correct,
      grid: gridRaw,
    };
  }

  async exists(roomId: string): Promise<boolean> {
    return (await this.redis.client.exists(roomKeys(roomId).meta)) === 1;
  }

  /** Rooms of the active set whose live state is no longer ACTIVE: their closing did not finish. */
  async interruptedClosures(): Promise<string[]> {
    const interrupted: string[] = [];
    for (const roomId of await this.redis.client.smembers(ACTIVE_ROOMS_KEY)) {
      const status = await this.redis.client.hget(
        roomKeys(roomId).meta,
        'status',
      );
      if (status !== null && status !== 'ACTIVE') interrupted.push(roomId);
    }
    return interrupted;
  }

  /** Index of the last cell that a participant wrote, null when he wrote none. */
  async lastWrittenCell(
    roomId: string,
    participantId: string,
  ): Promise<number | null> {
    const raw = await this.redis.client.get(
      roomKeys(roomId).last(participantId),
    );
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isInteger(value) && value >= 0 ? value : null;
  }

  /**
   * Last step of the closing of a room: every key of the room expires after
   * ROOM_REDIS_TTL_AFTER_CLOSE_S, then the room leaves the active set (last, so
   * that an interrupted release is done again). Refuses a room that is ACTIVE.
   */
  async release(roomId: string): Promise<void> {
    await this.queue.run(roomId, async () => {
      const keys = roomKeys(roomId);
      const client = this.redis.client;
      const status = await client.hget(keys.meta, 'status');
      if (status === 'ACTIVE') {
        throw new Error(
          `Room ${roomId} is still active: it cannot be released`,
        );
      }
      if (status !== null) {
        const names = [
          keys.meta,
          keys.grid,
          keys.target,
          keys.cellSeq,
          keys.events,
          keys.presence,
          keys.absent,
        ];
        for (const pattern of keys.participantPatterns()) {
          names.push(...(await this.scanKeys(pattern)));
        }
        const transaction = client.multi();
        for (const name of names) {
          transaction.expire(
            name,
            this.config.values.ROOM_REDIS_TTL_AFTER_CLOSE_S,
          );
        }
        execValues(await transaction.exec(), 'Room release');
      }
      await client.srem(ACTIVE_ROOMS_KEY, roomId);
    });
  }

  /**
   * Brings the live state of a room back after Redis restarted, inside the
   * queue of the room. `prepare` runs first (PostgreSQL: the epoch is
   * incremented there, then Redis is set to the same value, never incremented
   * on its own side).
   * The state is kept when Redis still holds it and its seq is not below what
   * PostgreSQL persisted: the events that a restart lost are not restored, the
   * new epoch makes the clients resynchronise. Otherwise the state is rebuilt
   * from the journal. In both cases the consumer group is created from the
   * persisted seq, so that no event above it is ever skipped.
   */
  async recover(
    roomId: string,
    prepare: () => Promise<RecoveryInput>,
  ): Promise<RecoveryOutcome> {
    return this.queue.run(roomId, async (): Promise<RecoveryOutcome> => {
      const input = await prepare();
      const keys = roomKeys(roomId);
      const client = this.redis.client;

      const rawSeq = await client.hget(keys.meta, 'seq');
      const liveSeq = rawSeq === null ? null : Number(rawSeq);
      const trustworthy =
        liveSeq !== null &&
        Number.isInteger(liveSeq) &&
        liveSeq >= input.persistedSeq;

      if (trustworthy) {
        execValues(
          await client
            .multi()
            .hset(keys.meta, 'epoch', input.epoch)
            .sadd(ACTIVE_ROOMS_KEY, roomId)
            .exec(),
          'Room recovery',
        );
        await this.ensureConsumerGroup(keys.events, `${input.persistedSeq}-0`);
        return 'kept';
      }

      const state = await input.rebuild();
      // A stale undo stack could match the rebuilt cell seqs and restore
      // values that no longer exist: every gesture key goes.
      await this.deleteParticipantKeys(roomId);
      execValues(
        await client
          .multi()
          .del(keys.meta, keys.grid, keys.target, keys.cellSeq, keys.events)
          .hset(keys.meta, {
            status: state.status,
            seq: input.persistedSeq,
            epoch: input.epoch,
            correct: state.correct,
            width: state.width,
            height: state.height,
            colorCount: state.colorCount,
            paintable: state.paintableCells,
            puzzleId: state.puzzleId,
            lastActivityMs: Date.now(),
          })
          .set(keys.grid, state.grid)
          .set(keys.target, state.targetGrid)
          .set(keys.cellSeq, cellSeqBuffer(state.cellSeq))
          .sadd(ACTIVE_ROOMS_KEY, roomId)
          .exec(),
        'Room rebuild',
      );
      await this.ensureConsumerGroup(keys.events);
      return 'rebuilt';
    });
  }

  /**
   * Events with seq > afterSeq, in order, contiguous, at most `limit`.
   * The stream only keeps what PostgreSQL has not acknowledged yet, so when it
   * no longer starts right after `afterSeq`, the older part comes from
   * `room_events`. The stream is read first: whatever it already lost is
   * guaranteed to be in the database.
   */
  async eventsSince(
    roomId: string,
    afterSeq: number,
    limit: number,
  ): Promise<EventDto[]> {
    if (!Number.isInteger(afterSeq) || afterSeq < 0) {
      throw new RangeError('afterSeq must be an integer of 0 or more');
    }
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError('limit must be an integer of 1 or more');
    }

    const entries = await this.redis.client.xrange(
      roomKeys(roomId).events,
      `(${afterSeq}-0`,
      '+',
      'COUNT',
      limit,
    );
    const fromStream = entries.map(parseStreamEntry);
    const first = fromStream[0];

    let events: StoredEvent[];
    if (first !== undefined && first.seq === afterSeq + 1) {
      events = fromStream;
    } else {
      const rows = await this.prisma.roomEvent.findMany({
        where: {
          roomId,
          seq:
            first === undefined
              ? { gt: afterSeq }
              : { gt: afterSeq, lte: first.seq - 1 },
        },
        orderBy: { seq: 'asc' },
        take: limit,
      });
      const fromDatabase = rows.map((row) =>
        parseStoredEvent({
          seq: row.seq,
          epoch: row.epoch,
          type: row.type,
          participantId: row.participantId,
          actionId: row.actionId,
          occurredAt: row.occurredAt.getTime(),
          payload: row.payload,
        }),
      );
      events = [...fromDatabase, ...fromStream].slice(0, limit);
    }

    assertContiguous(afterSeq, events);
    return events.map(toEventDto);
  }

  private async ensureConsumerGroup(
    streamKey: string,
    startId = '$',
  ): Promise<void> {
    try {
      await this.redis.client.call(
        'XGROUP',
        'CREATE',
        streamKey,
        PERSIST_GROUP,
        startId,
        'MKSTREAM',
      );
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('BUSYGROUP'))) {
        throw error;
      }
    }
  }

  /** Removes the undo stacks, gestures, last cells and command memory of a room. */
  private async deleteParticipantKeys(roomId: string): Promise<void> {
    for (const pattern of roomKeys(roomId).participantPatterns()) {
      const found = await this.scanKeys(pattern);
      if (found.length > 0) await this.redis.client.del(...found);
    }
  }

  private async scanKeys(pattern: string): Promise<string[]> {
    const found: string[] = [];
    let cursor = '0';
    do {
      const [next, batch] = await this.redis.client.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        200,
      );
      found.push(...batch);
      cursor = next;
    } while (cursor !== '0');
    return found;
  }
}
