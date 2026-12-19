import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PinoLogger } from 'nestjs-pino';
import { ConfigService } from '../../config/config.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RedisService } from '../../infra/redis/redis.service.js';
import {
  ACTIVE_ROOMS_KEY,
  PERSIST_GROUP,
  roomKeys,
} from '../../infra/redis/room-keys.js';
import {
  EVENT_WIRE_NAMES,
  isDrawingEvent,
  type StoredEvent,
} from '../../protocol/events.js';
import { EventBus } from '../engine/event-bus.js';
import { parseStreamEntry } from '../engine/stream-entry.js';
import { backoffMs } from './flush-backoff.js';
import { parseReadReply, type StreamEntry } from './stream-reply.js';

/** Name of the only consumer of the group: there is one process. */
export const FLUSH_CONSUMER = 'flusher';

const MAX_BATCHES_PER_ROOM_PER_PASS = 20;

const CLOSING_EVENTS = new Set<string>([
  EVENT_WIRE_NAMES.ROOM_COMPLETED,
  EVENT_WIRE_NAMES.ROOM_ENDED,
  EVENT_WIRE_NAMES.ROOM_EXPIRED,
]);

interface Failure {
  failures: number;
  retryAt: number;
}

function assertContiguous(events: readonly StoredEvent[]): void {
  for (let index = 1; index < events.length; index += 1) {
    const previous = events[index - 1];
    const current = events[index];
    if (
      previous !== undefined &&
      current !== undefined &&
      current.seq !== previous.seq + 1
    ) {
      throw new Error(
        `Journal gap: the event ${current.seq} follows the event ${previous.seq}`,
      );
    }
  }
}

/**
 * Copies the event streams of Redis to PostgreSQL. One loop for the whole
 * process: a pass is scheduled when the previous one ended, never two at once,
 * and no XREADGROUP blocks (a blocking read would hold a connection per room).
 *
 * Per room and per batch: read, one PostgreSQL transaction (insert that
 * ignores duplicates, then persisted_seq that never goes back), XACK, XTRIM.
 * A crash between the transaction and the XACK delivers the batch again, which
 * the key (room_id, seq) makes harmless.
 */
@Injectable()
export class JournalFlusher {
  private tail: Promise<void> = Promise.resolve();
  private timer: NodeJS.Timeout | undefined;
  private unsubscribe: (() => void) | undefined;
  private running = false;
  /** Rooms whose pending entries were read again since the last failure. */
  private readonly pendingChecked = new Set<string>();
  private readonly failing = new Map<string, Failure>();

  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly bus: EventBus,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(JournalFlusher.name);
  }

  /** Starts the loop, and drains a room as soon as its closing event is published. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.unsubscribe = this.bus.subscribe(({ roomId, event }) => {
      if (!CLOSING_EVENTS.has(event.type)) return;
      this.drainRoom(roomId).catch((err: unknown) => {
        this.logger.error(
          { err, roomId },
          'Could not drain the journal of a closing room',
        );
      });
    });
    this.schedule();
  }

  /** Stops the loop and waits for the pass that is running. */
  async stop(): Promise<void> {
    this.running = false;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    await this.tail;
  }

  /** Flushes a room until its stream holds nothing more. Rejects on failure. */
  drainRoom(roomId: string): Promise<void> {
    return this.exclusive(() => this.drainOne(roomId));
  }

  /** Drains every room of the active set. A failing room is logged, the others go on. */
  drainAll(): Promise<void> {
    return this.exclusive(async () => {
      for (const roomId of await this.activeRooms()) {
        try {
          await this.drainOne(roomId);
        } catch (err) {
          this.logger.error(
            { err, roomId },
            'Could not drain the journal of a room at shutdown',
          );
        }
      }
    });
  }

  // -------------------------------------------------------------------------
  //  Loop
  // -------------------------------------------------------------------------

  /** Every pass and every drain goes through here: one at a time. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task);
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private schedule(): void {
    if (!this.running) return;
    this.timer = setTimeout(() => {
      void this.tick();
    }, this.config.values.FLUSH_INTERVAL_MS);
  }

  private async tick(): Promise<void> {
    try {
      await this.exclusive(() => this.pass());
    } catch (err) {
      this.logger.error({ err }, 'A flush pass failed');
    } finally {
      this.schedule();
    }
  }

  private async pass(): Promise<void> {
    const { FLUSH_BATCH_SIZE } = this.config.values;
    const now = Date.now();
    for (const roomId of await this.activeRooms()) {
      const failure = this.failing.get(roomId);
      if (failure !== undefined && failure.retryAt > now) continue;
      try {
        for (let n = 0; n < MAX_BATCHES_PER_ROOM_PER_PASS; n += 1) {
          if ((await this.flushBatch(roomId)) < FLUSH_BATCH_SIZE) break;
        }
        this.failing.delete(roomId);
      } catch (err) {
        const failures = (failure?.failures ?? 0) + 1;
        this.failing.set(roomId, {
          failures,
          retryAt: Date.now() + backoffMs(failures),
        });
        this.logger.error({ err, roomId, failures }, 'Journal flush failed');
      }
    }
  }

  private async activeRooms(): Promise<string[]> {
    const rooms = await this.redis.client.smembers(ACTIVE_ROOMS_KEY);
    const active = new Set(rooms);
    for (const known of Array.from(this.pendingChecked)) {
      if (!active.has(known)) this.pendingChecked.delete(known);
    }
    for (const known of Array.from(this.failing.keys())) {
      if (!active.has(known)) this.failing.delete(known);
    }
    return rooms;
  }

  // -------------------------------------------------------------------------
  //  One room
  // -------------------------------------------------------------------------

  private async drainOne(roomId: string): Promise<void> {
    while ((await this.flushBatch(roomId)) > 0) {
      // Goes on until the stream holds nothing more.
    }
  }

  /**
   * Flushes one batch and returns how many entries it handled. The entries
   * that a previous batch delivered without acknowledging them come first:
   * nothing above them is read before they are persisted, so the journal
   * stays in the order of seq.
   */
  private async flushBatch(roomId: string): Promise<number> {
    try {
      if (!this.pendingChecked.has(roomId)) {
        const pending = await this.readBatch(roomId, '0');
        if (pending.length > 0) {
          await this.persist(roomId, pending);
          return pending.length;
        }
        this.pendingChecked.add(roomId);
      }
      const fresh = await this.readBatch(roomId, '>');
      if (fresh.length === 0) return 0;
      await this.persist(roomId, fresh);
      return fresh.length;
    } catch (error) {
      // Whatever was delivered stays pending: read it again before going on.
      this.pendingChecked.delete(roomId);
      throw error;
    }
  }

  private async readBatch(
    roomId: string,
    from: '0' | '>',
  ): Promise<StreamEntry[]> {
    const raw = await this.redis.client.call(
      'XREADGROUP',
      'GROUP',
      PERSIST_GROUP,
      FLUSH_CONSUMER,
      'COUNT',
      this.config.values.FLUSH_BATCH_SIZE,
      'STREAMS',
      roomKeys(roomId).events,
      from,
    );
    return parseReadReply(raw);
  }

  private async persist(
    roomId: string,
    entries: readonly StreamEntry[],
  ): Promise<void> {
    const events: StoredEvent[] = [];
    for (const entry of entries) {
      if (entry.fields === null) continue;
      events.push(parseStreamEntry([entry.id, entry.fields]));
    }
    if (events.length > 0) await this.store(roomId, events);

    const key = roomKeys(roomId).events;
    await this.redis.client.xack(
      key,
      PERSIST_GROUP,
      ...entries.map((entry) => entry.id),
    );
    const last = events.at(-1);
    if (last !== undefined) {
      // Everything up to this seq is acknowledged and persisted. The stream
      // keeps only what PostgreSQL does not hold yet.
      await this.redis.client.call('XTRIM', key, 'MINID', `${last.seq + 1}-0`);
    }
  }

  /**
   * One transaction: the insert ignores events that are already there, then
   * persisted_seq moves forward only. correct_cells is read in Redis at the
   * time of the flush: it is a figure for lists, not aligned on persisted_seq.
   * ASSUMPTION: last_activity_at follows the drawing events only (it feeds the
   * expiry of idle rooms), not the member events.
   * The insert is raw SQL because the payload is JSON that the stream gave back
   * as `unknown`, which Prisma's createMany types do not accept without a cast.
   * ON CONFLICT DO NOTHING is the same as createMany with skipDuplicates.
   */
  private async store(
    roomId: string,
    events: readonly StoredEvent[],
  ): Promise<void> {
    const first = events[0];
    const last = events.at(-1);
    if (first === undefined || last === undefined) return;
    assertContiguous(events);

    const correct = await this.readCorrect(roomId);
    const lastDrawingAt = events
      .filter((event) => isDrawingEvent(event.type))
      .reduce<number | null>(
        (latest, event) =>
          latest === null || event.occurredAt > latest
            ? event.occurredAt
            : latest,
        null,
      );

    const rows = events.map(
      (event) =>
        Prisma.sql`(${roomId}::uuid, ${event.seq}, ${event.epoch}, ${event.type}::event_type,
          ${event.participantId}::uuid, ${event.actionId}::uuid,
          ${JSON.stringify(event.payload)}::jsonb, ${new Date(event.occurredAt)}::timestamptz)`,
    );
    const correctCells =
      correct === null
        ? Prisma.empty
        : Prisma.sql`, correct_cells = ${correct}`;
    const activity =
      lastDrawingAt === null
        ? Prisma.empty
        : Prisma.sql`, last_activity_at = GREATEST(last_activity_at, ${new Date(lastDrawingAt)}::timestamptz)`;

    await this.prisma.$transaction(async (tx) => {
      const room = await tx.room.findUnique({
        where: { id: roomId },
        select: { persistedSeq: true },
      });
      if (room === null) {
        throw new Error(`Room ${roomId} is not in the database`);
      }
      // The events at or below persisted_seq are redeliveries. A first event
      // above persisted_seq + 1 means that events were lost on the way.
      if (first.seq > room.persistedSeq + 1) {
        throw new Error(
          `Journal gap in room ${roomId}: ${room.persistedSeq} events are persisted but the stream starts at ${first.seq}`,
        );
      }
      await tx.$executeRaw`
        INSERT INTO room_events
          (room_id, seq, epoch, type, participant_id, action_id, payload, occurred_at)
        VALUES ${Prisma.join(rows)}
        ON CONFLICT (room_id, seq) DO NOTHING`;
      await tx.$executeRaw`
        UPDATE rooms
        SET persisted_seq = GREATEST(persisted_seq, ${last.seq})${correctCells}${activity}
        WHERE id = ${roomId}::uuid`;
    });
  }

  private async readCorrect(roomId: string): Promise<number | null> {
    const raw = await this.redis.client.hget(roomKeys(roomId).meta, 'correct');
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isInteger(value) && value >= 0 ? value : null;
  }
}
