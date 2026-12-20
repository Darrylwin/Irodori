import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { decodeGrid, encodeGrid } from '../../common/grid-codec.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import {
  type RebuiltState,
  RoomEngine,
  type RecoveryInput,
  type RecoveryOutcome,
} from '../engine/room-engine.js';
import { Replayer } from '../engine/replay.js';
import { JournalReader } from './journal-reader.js';

const claimedRoomSchema = z.array(
  z.object({
    epoch: z.number().int(),
    persistedSeq: z.number().int(),
    puzzleId: z.string(),
  }),
);

/** The room is not ACTIVE in PostgreSQL (closed meanwhile, or unknown). */
class RoomNotActiveError extends Error {
  constructor(roomId: string) {
    super(`Room ${roomId} is not active in the database`);
    this.name = 'RoomNotActiveError';
  }
}

/** Brings the live state of an ACTIVE room back from PostgreSQL. */
@Injectable()
export class RebuildService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reader: JournalReader,
    private readonly engine: RoomEngine,
  ) {}

  /** `skipped` when the room is no longer ACTIVE in PostgreSQL. */
  async recoverRoom(roomId: string): Promise<RecoveryOutcome | 'skipped'> {
    try {
      return await this.engine.recover(roomId, () => this.prepare(roomId));
    } catch (error) {
      if (error instanceof RoomNotActiveError) return 'skipped';
      throw error;
    }
  }

  /**
   * PostgreSQL first: the epoch is incremented in one statement that also
   * reads the persisted seq. If a later step fails, the epoch stays
   * incremented, which only costs the clients one more resynchronisation.
   */
  private async prepare(roomId: string): Promise<RecoveryInput> {
    const rows = claimedRoomSchema.parse(
      await this.prisma.$queryRaw`
        UPDATE rooms SET epoch = epoch + 1
        WHERE id = ${roomId}::uuid AND status = 'ACTIVE'
        RETURNING epoch, persisted_seq AS "persistedSeq", puzzle_id AS "puzzleId"`,
    );
    const room = rows[0];
    if (room === undefined) throw new RoomNotActiveError(roomId);
    return {
      epoch: room.epoch,
      persistedSeq: room.persistedSeq,
      rebuild: () => this.buildState(roomId, room.puzzleId, room.persistedSeq),
    };
  }

  // ASSUMPTION: no CHECKPOINT snapshot is ever written yet, so the replay
  // always starts from the first event.
  private async buildState(
    roomId: string,
    puzzleId: string,
    persistedSeq: number,
  ): Promise<RebuiltState> {
    const puzzle = await this.prisma.puzzle.findUniqueOrThrow({
      where: { id: puzzleId },
      select: {
        width: true,
        height: true,
        colorCount: true,
        paintableCells: true,
        targetGrid: true,
      },
    });
    const replayer = new Replayer(puzzle.width * puzzle.height);

    for await (const page of this.reader.pages(roomId, {
      upToSeq: persistedSeq,
    })) {
      for (const event of page) {
        if (event.seq !== replayer.lastSeq + 1) {
          throw new Error(
            `Journal gap in room ${roomId}: expected the event ${replayer.lastSeq + 1} but found ${event.seq}`,
          );
        }
        replayer.apply(event);
      }
    }
    if (replayer.lastSeq !== persistedSeq) {
      throw new Error(
        `Journal incomplete in room ${roomId}: ${persistedSeq} events were persisted, ${replayer.lastSeq} were found`,
      );
    }

    const target = decodeGrid(puzzle.targetGrid);
    let correct = 0;
    target.forEach((expected, index) => {
      if (expected !== 0 && replayer.grid[index] === expected) correct += 1;
    });

    return {
      puzzleId,
      status: replayer.closingStatus ?? 'ACTIVE',
      width: puzzle.width,
      height: puzzle.height,
      colorCount: puzzle.colorCount,
      paintableCells: puzzle.paintableCells,
      targetGrid: puzzle.targetGrid,
      grid: encodeGrid(replayer.grid),
      cellSeq: replayer.cellSeq,
      correct,
    };
  }
}
