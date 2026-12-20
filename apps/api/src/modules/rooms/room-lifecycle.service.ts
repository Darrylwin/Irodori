import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AppError } from '../../common/errors.js';
import { decodeGrid } from '../../common/grid-codec.js';
import { ConfigService } from '../../config/config.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type {
  AppendableEventType,
  ClosingStatus,
} from '../../protocol/events.js';
import { RoomEngine } from '../engine/room-engine.js';
import { JournalFlusher } from '../journal/journal-flusher.js';
import { JournalReader } from '../journal/journal-reader.js';
import { RebuildService } from '../journal/rebuild.service.js';
import { EMPTY_STATS, StatsAccumulator } from './room-stats.js';

const DAY_MS = 86_400_000;

const CLOSING_STATUSES = [
  'COMPLETED',
  'ENDED',
  'EXPIRED',
] as const satisfies readonly ClosingStatus[];

const CLOSING_EVENT = {
  COMPLETED: 'ROOM_COMPLETED',
  ENDED: 'ROOM_ENDED',
  EXPIRED: 'ROOM_EXPIRED',
} as const satisfies Record<ClosingStatus, AppendableEventType>;

function statusOfClosingEvent(type: string): ClosingStatus | undefined {
  return CLOSING_STATUSES.find((status) => CLOSING_EVENT[status] === type);
}

const closedRoom = () => new AppError('ROOM_CLOSED', 'The room is closed');

/**
 * Closing of a room (ADR 022). The closing event leaves ACTIVE in Redis
 * atomically (no painting can follow), then everything else is derived and
 * idempotent: drain of the flush, one PostgreSQL transaction (status, FINAL
 * snapshot), statistics from the journal, expiry of the live state. A step that
 * did not finish is finished by the next call or at the next startup.
 */
@Injectable()
export class RoomLifecycleService {
  /** Two closings of the same room at once share one execution. */
  private readonly finalizing = new Map<string, Promise<void>>();

  constructor(
    private readonly engine: RoomEngine,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly flusher: JournalFlusher,
    private readonly reader: JournalReader,
    private readonly rebuild: RebuildService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(RoomLifecycleService.name);
  }

  async close(
    roomId: string,
    status: ClosingStatus,
    authorId: string | null,
  ): Promise<void> {
    await this.ensureLive(roomId);
    try {
      await this.engine.append(
        roomId,
        CLOSING_EVENT[status],
        authorId,
        {},
        { newStatus: status },
      );
    } catch (error) {
      if (error instanceof AppError && error.code === 'ROOM_CLOSED') {
        await this.healInterrupted(roomId);
      }
      throw error;
    }
    await this.finalize(roomId);
  }

  /** Finishes the closing of every room whose live state is closed but that is still in the active set. */
  async resumeInterrupted(): Promise<void> {
    for (const roomId of await this.engine.interruptedClosures()) {
      try {
        await this.finalize(roomId);
        this.logger.info({ roomId }, 'Resumed an interrupted room closing');
      } catch (err) {
        this.logger.error(
          { err, roomId },
          'Could not finish an interrupted room closing',
        );
      }
    }
  }

  /**
   * A room that is absent from Redis but ACTIVE in the database is rebuilt
   * before it can be closed: the live state is the one that holds the closing
   * event.
   */
  private async ensureLive(roomId: string): Promise<void> {
    if (await this.engine.exists(roomId)) return;
    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      select: { status: true },
    });
    if (room === null) {
      throw new AppError('NOT_FOUND', 'The room does not exist');
    }
    if (room.status !== 'ACTIVE') throw closedRoom();
    if ((await this.rebuild.recoverRoom(roomId)) === 'skipped') {
      throw closedRoom();
    }
  }

  /** The live state was closed by an earlier closing that did not reach the database. */
  private async healInterrupted(roomId: string): Promise<void> {
    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      select: { status: true },
    });
    if (room?.status !== 'ACTIVE') return;
    try {
      await this.finalize(roomId);
    } catch (err) {
      this.logger.error(
        { err, roomId },
        'Could not finish an interrupted room closing',
      );
    }
  }

  private finalize(roomId: string): Promise<void> {
    const running = this.finalizing.get(roomId);
    if (running !== undefined) return running;
    const task = this.runFinalization(roomId).finally(() => {
      this.finalizing.delete(roomId);
    });
    this.finalizing.set(roomId, task);
    return task;
  }

  private async runFinalization(roomId: string): Promise<void> {
    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      select: { status: true, puzzle: { select: { targetGrid: true } } },
    });
    if (room === null) {
      throw new Error(`Room ${roomId} is not in the database`);
    }
    if (room.status === 'ACTIVE') await this.persistClosure(roomId);
    await this.writeStats(roomId, room.puzzle.targetGrid);
    await this.engine.release(roomId);
  }

  /**
   * Drain, then one transaction. Once the closing event is appended no event
   * can follow, so the drained journal ends exactly at the seq of the live state.
   */
  private async persistClosure(roomId: string): Promise<void> {
    await this.flusher.drainRoom(roomId);
    const snapshot = await this.engine.snapshot(roomId);
    if (snapshot.status === 'ACTIVE') {
      throw new Error(`Room ${roomId} is still active in the live state`);
    }

    const closing = await this.prisma.roomEvent.findUnique({
      where: { roomId_seq: { roomId, seq: snapshot.seq } },
      select: { type: true, occurredAt: true },
    });
    if (
      closing === null ||
      statusOfClosingEvent(closing.type) !== snapshot.status
    ) {
      throw new Error(
        `The journal of room ${roomId} does not end with its closing event`,
      );
    }

    const { JOURNAL_RETENTION_DAYS } = this.config.values;
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.room.findUniqueOrThrow({
        where: { id: roomId },
        select: { persistedSeq: true },
      });
      if (row.persistedSeq !== snapshot.seq) {
        throw new Error(
          `Room ${roomId}: ${row.persistedSeq} events are persisted, the live state is at ${snapshot.seq}`,
        );
      }
      await tx.room.updateMany({
        where: { id: roomId, status: 'ACTIVE' },
        data: {
          status: snapshot.status,
          closedAt: closing.occurredAt,
          correctCells: snapshot.correctCells,
          journalExpiresAt: new Date(
            closing.occurredAt.getTime() + JOURNAL_RETENTION_DAYS * DAY_MS,
          ),
        },
      });
      await tx.roomSnapshot.createMany({
        data: [
          {
            roomId,
            seq: snapshot.seq,
            epoch: snapshot.epoch,
            reason: 'FINAL',
            grid: snapshot.grid,
            correctCells: snapshot.correctCells,
          },
        ],
        skipDuplicates: true,
      });
    });
  }

  /** From the journal and the FINAL snapshot of the database: it does not need Redis. */
  private async writeStats(roomId: string, targetGrid: string): Promise<void> {
    const final = await this.prisma.roomSnapshot.findFirst({
      where: { roomId, reason: 'FINAL' },
      select: { grid: true },
    });
    if (final === null) {
      throw new Error(`Room ${roomId} has no FINAL snapshot`);
    }
    const participants = await this.prisma.roomParticipant.findMany({
      where: { roomId },
      select: { id: true },
    });

    const accumulator = new StatsAccumulator(final.grid.length);
    for await (const page of this.reader.pages(roomId)) {
      for (const event of page) accumulator.apply(event);
    }
    const stats = accumulator.finish(
      decodeGrid(final.grid),
      decodeGrid(targetGrid),
    );

    await this.prisma.$transaction(
      participants.map((participant) =>
        this.prisma.roomParticipant.update({
          where: { id: participant.id },
          data: { stats: stats.get(participant.id) ?? EMPTY_STATS },
        }),
      ),
    );
  }
}
