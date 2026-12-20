import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PinoLogger } from 'nestjs-pino';
import { ANONYMIZED_DISPLAY_NAME } from '../../common/anonymized-display-name.js';
import { AppError } from '../../common/errors.js';
import { ConfigService } from '../../config/config.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { PresenceService } from '../presence/presence.service.js';
import { RoomLifecycleService } from '../rooms/room-lifecycle.service.js';

const DAY_MS = 86_400_000;
const SESSION_RETENTION_DAYS = 7;
const BATCH = 500;

/** The slow jobs. Each one takes `now` so that tests control the clock. */
@Injectable()
export class MaintenanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly presence: PresenceService,
    private readonly lifecycle: RoomLifecycleService,
    private readonly config: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(MaintenanceService.name);
  }

  /** A room nobody drew in for ROOM_IDLE_EXPIRY_MS and nobody is connected to expires. */
  async expireIdleRooms(now: number): Promise<number> {
    const cutoff = new Date(now - this.config.values.ROOM_IDLE_EXPIRY_MS);
    const idle = await this.prisma.room.findMany({
      where: { status: 'ACTIVE', lastActivityAt: { lt: cutoff } },
      select: { id: true },
    });
    let expired = 0;
    for (const { id } of idle) {
      try {
        if ((await this.presence.list(id)).length > 0) continue;
        await this.lifecycle.close(id, 'EXPIRED', null);
        expired += 1;
      } catch (err) {
        if (err instanceof AppError && err.code === 'ROOM_CLOSED') continue;
        this.logger.error({ err, roomId: id }, 'Could not expire a room');
      }
    }
    return expired;
  }

  /** Deletes the journal of the closed rooms whose retention ended. The FINAL snapshot stays. */
  async purgeJournals(now: number): Promise<number> {
    const due = await this.prisma.room.findMany({
      where: {
        status: { not: 'ACTIVE' },
        journalExpiresAt: { lt: new Date(now) },
        journalPurgedAt: null,
      },
      select: { id: true },
      take: 50,
    });
    for (const { id } of due) {
      await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL app.allow_event_purge = 'on'`;
        await tx.roomEvent.deleteMany({ where: { roomId: id } });
        await tx.room.update({
          where: { id },
          data: { journalPurgedAt: new Date(now) },
        });
      });
    }
    return due.length;
  }

  /** Sessions that expired or were revoked more than a week ago. */
  async purgeSessions(now: number): Promise<number> {
    const cutoff = new Date(now - SESSION_RETENTION_DAYS * DAY_MS);
    const { count } = await this.prisma.session.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }],
      },
    });
    return count;
  }

  /**
   * Guests that did nothing for GUEST_INACTIVITY_DAYS and sit in no active room:
   * anonymized when they have a history (rooms reference them), removed when
   * they never joined a room.
   */
  async anonymizeInactiveGuests(
    now: number,
  ): Promise<{ deleted: number; anonymized: number }> {
    const cutoff = new Date(
      now - this.config.values.GUEST_INACTIVITY_DAYS * DAY_MS,
    );
    const inactive: Prisma.UserWhereInput = {
      kind: 'GUEST',
      anonymizedAt: null,
      lastSeenAt: { lt: cutoff },
      participations: { none: { room: { status: 'ACTIVE' } } },
    };
    const rows = await this.prisma.user.findMany({
      where: inactive,
      select: { id: true, _count: { select: { participations: true } } },
      take: BATCH,
    });
    const never = rows
      .filter((row) => row._count.participations === 0)
      .map((row) => row.id);
    const known = rows
      .filter((row) => row._count.participations > 0)
      .map((row) => row.id);

    await this.prisma.$transaction([
      this.prisma.user.deleteMany({ where: { id: { in: never } } }),
      this.prisma.session.deleteMany({ where: { userId: { in: known } } }),
      this.prisma.user.updateMany({
        where: { id: { in: known } },
        data: {
          displayName: ANONYMIZED_DISPLAY_NAME,
          anonymizedAt: new Date(now),
        },
      }),
    ]);
    return { deleted: never.length, anonymized: known.length };
  }
}
