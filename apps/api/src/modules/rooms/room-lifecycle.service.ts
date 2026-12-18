import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { ConfigService } from '../../config/config.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type {
  AppendableEventType,
  ClosingStatus,
} from '../../protocol/events.js';
import { RoomEngine } from '../engine/room-engine.js';

const DAY_MS = 86_400_000;

const CLOSING_EVENT = {
  COMPLETED: 'ROOM_COMPLETED',
  ENDED: 'ROOM_ENDED',
  EXPIRED: 'ROOM_EXPIRED',
} as const satisfies Record<ClosingStatus, AppendableEventType>;

const closingPayloadSchema = z.object({
  correctCells: z.number().int().nonnegative(),
});

/**
 * Closing of a room, first part: the closing event leaves ACTIVE in Redis
 * atomically (no painting can follow), then the row of PostgreSQL follows.
 * The FINAL snapshot, the drain of the flush, the statistics and the expiry of
 * the Redis keys belong to the journal and lifecycle tasks.
 */
@Injectable()
export class RoomLifecycleService {
  constructor(
    private readonly engine: RoomEngine,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async close(
    roomId: string,
    status: ClosingStatus,
    authorId: string | null,
  ): Promise<void> {
    const appended = await this.engine.append(
      roomId,
      CLOSING_EVENT[status],
      authorId,
      {},
      { newStatus: status },
    );
    const { correctCells } = closingPayloadSchema.parse(appended.event.payload);
    const closedAt = new Date(appended.event.occurredAt);

    await this.prisma.room.updateMany({
      where: { id: roomId, status: 'ACTIVE' },
      data: {
        status,
        closedAt,
        correctCells,
        journalExpiresAt: new Date(
          closedAt.getTime() +
            this.config.values.JOURNAL_RETENTION_DAYS * DAY_MS,
        ),
      },
    });
  }
}
