import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { ConfigService } from '../../config/config.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { BotService } from '../bot/bot.service.js';
import { RoomEngine } from '../engine/room-engine.js';
import { PresenceService } from '../presence/presence.service.js';
import { RoomsService } from '../rooms/rooms.service.js';

/**
 * The fast sweep: for every ACTIVE room that has a live state, notes who is
 * absent, hands the host role over, makes the members that stayed away too long
 * leave, then lets the bot decide. One room failing never stops the others.
 */
@Injectable()
export class RoomSweepService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly presence: PresenceService,
    private readonly engine: RoomEngine,
    private readonly rooms: RoomsService,
    private readonly bot: BotService,
    private readonly config: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(RoomSweepService.name);
  }

  /** `now` is a parameter so that tests control the clock. */
  async sweep(now: number): Promise<void> {
    const rooms = await this.prisma.room.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true },
    });
    for (const { id } of rooms) {
      try {
        if (await this.engine.exists(id)) await this.sweepRoom(id, now);
      } catch (err) {
        this.logger.error({ err, roomId: id }, 'Room sweep failed');
      }
    }
  }

  private async sweepRoom(roomId: string, now: number): Promise<void> {
    const { HOST_TRANSFER_GRACE_MS, PARTICIPANT_TIMEOUT_MS } =
      this.config.values;
    const humans = await this.prisma.roomParticipant.findMany({
      where: { roomId, kind: 'HUMAN', status: 'ACTIVE' },
      select: { id: true, role: true, lastSeenAt: true },
    });
    const state = await this.presence.sweep(
      roomId,
      humans.map((human) => human.id),
      now,
    );

    // An absence never starts before the last admission or return of the member:
    // what was noted before a departure does not count after a return.
    const absentSince = new Map<string, number>();
    for (const human of humans) {
      const noted = state.absentSince.get(human.id);
      if (noted !== undefined) {
        absentSince.set(human.id, Math.max(noted, human.lastSeenAt.getTime()));
      }
    }

    const host = humans.find((human) => human.role === 'HOST');
    const hostAbsentSince =
      host === undefined ? undefined : absentSince.get(host.id);
    if (
      host !== undefined &&
      hostAbsentSince !== undefined &&
      now - hostAbsentSince >= HOST_TRANSFER_GRACE_MS
    ) {
      const connected = humans
        .filter((human) => human.id !== host.id && state.present.has(human.id))
        .map((human) => human.id);
      if (connected.length > 0) {
        await this.rooms.handOverHost(roomId, host.id, connected);
      }
    }

    const activeHumans = new Set(humans.map((human) => human.id));
    for (const [participantId, since] of absentSince) {
      if (now - since < PARTICIPANT_TIMEOUT_MS) continue;
      await this.rooms.timeoutMember(roomId, participantId);
      activeHumans.delete(participantId);
    }

    await this.bot.reconcile(
      roomId,
      { activeHumans, present: state.present, absentSince },
      now,
    );
  }
}
