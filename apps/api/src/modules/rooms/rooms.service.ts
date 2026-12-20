import { Injectable } from '@nestjs/common';
import type { Prisma, RoomParticipant } from '@prisma/client';
import { PinoLogger } from 'nestjs-pino';
import type { AuthContext } from '../../common/auth-context.js';
import { AppError } from '../../common/errors.js';
import { isUniqueViolation } from '../../common/prisma-errors.js';
import { ConfigService } from '../../config/config.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type {
  AcceptedInviteDto,
  AuthResponse,
  InviteDto,
  InvitePreviewDto,
  JoinedRoomDto,
  MyRoomsPageDto,
  RoomDto,
  RoomResultDto,
} from '../../protocol/dto.js';
import type {
  AcceptInviteBody,
  CreateInviteBody,
  CreateRoomBody,
  JoinRoomBody,
  ListMyRoomsQuery,
} from '../../protocol/rooms.schemas.js';
import { AuthService } from '../auth/auth.service.js';
import { RoomEngine } from '../engine/room-engine.js';
import { InvitesService } from '../invites/invites.service.js';
import { resolveDisplayName } from './display-name.js';
import { generateRoomCode } from './room-code.js';
import { decodeCursor, encodeCursor } from './room-cursor.js';
import {
  type PendingEvent,
  RoomEventPublisher,
} from './room-event-publisher.js';
import { RoomLifecycleService } from './room-lifecycle.service.js';
import { RoomLimits } from './room-limits.service.js';
import {
  type Admitted,
  RoomMembershipService,
} from './room-membership.service.js';
import { RESULT_SELECT, toRoomResultDto } from './room-result.mapper.js';
import {
  PARTICIPATION_WITH_ROOM,
  ROOM_WITH_MEMBERS,
  toParticipantDto,
  toRoomDto,
  toRoomSummaryDto,
} from './room.mapper.js';

const MAX_HOSTED_ACTIVE_ROOMS = 5;
const MAX_CODE_ATTEMPTS = 5;
const DEFAULT_PAGE_SIZE = 20;

export interface BotSeat {
  participantId: string;
  /** False when the bot was already seated. */
  seated: boolean;
}

@Injectable()
export class RoomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly engine: RoomEngine,
    private readonly membership: RoomMembershipService,
    private readonly lifecycle: RoomLifecycleService,
    private readonly invites: InvitesService,
    private readonly auth: AuthService,
    private readonly limits: RoomLimits,
    private readonly events: RoomEventPublisher,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(RoomsService.name);
  }

  // -------------------------------------------------------------------------
  //  Creation and arrival
  // -------------------------------------------------------------------------

  async create(
    auth: AuthContext,
    body: CreateRoomBody,
  ): Promise<JoinedRoomDto> {
    await this.limits.assertCanCreate(auth.userId);

    // The catalogue is read through the table: only PUBLISHED puzzles are offered.
    const puzzle = await this.prisma.puzzle.findFirst({
      where: { id: body.puzzleId, status: 'PUBLISHED' },
      select: {
        id: true,
        width: true,
        height: true,
        colorCount: true,
        paintableCells: true,
        targetGrid: true,
      },
    });
    if (puzzle === null) {
      throw new AppError('NOT_FOUND', 'The puzzle does not exist');
    }
    const user = await this.loadUser(auth.userId);
    const maxPlayers = body.maxPlayers ?? this.config.values.MAX_PLAYERS;

    const { roomId, participant } = await this.insertRoom(
      auth.userId,
      puzzle.id,
      maxPlayers,
      resolveDisplayName(user.displayName, new Set()),
    );

    // PostgreSQL first, Redis second. If the live state cannot be created, the
    // room (which nobody knows yet) is removed instead of being left half made.
    try {
      await this.engine.activate({
        roomId,
        puzzleId: puzzle.id,
        width: puzzle.width,
        height: puzzle.height,
        colorCount: puzzle.colorCount,
        paintableCells: puzzle.paintableCells,
        targetGrid: puzzle.targetGrid,
      });
    } catch (error) {
      await this.discardRoom(roomId);
      throw error;
    }

    await this.events.publish(roomId, [
      this.joinedEvent(participant, 'created'),
    ]);
    return this.joined(roomId, participant);
  }

  async join(auth: AuthContext, body: JoinRoomBody): Promise<JoinedRoomDto> {
    await this.limits.assertCodeAllowed(auth.userId);
    await this.limits.assertCanJoin(auth.userId);

    const room = await this.prisma.room.findUnique({
      where: { code: body.code },
      select: { id: true },
    });
    if (room === null) {
      await this.limits.recordCodeFailure(auth.userId);
      throw new AppError('CODE_INVALID', 'The room code is not valid');
    }
    await this.limits.clearCodeFailures(auth.userId);

    const user = await this.loadUser(auth.userId);
    const admitted = await this.prisma.$transaction((tx) =>
      this.membership.admit(tx, {
        roomId: room.id,
        userId: auth.userId,
        displayName: user.displayName,
        joinMethod: 'ROOM_CODE',
      }),
    );
    await this.publishAdmission(room.id, admitted);
    return this.joined(room.id, admitted.participant);
  }

  invitePreview(token: string): Promise<InvitePreviewDto> {
    return this.invites.preview(token);
  }

  async acceptInvite(
    token: string,
    body: AcceptInviteBody,
    auth: AuthContext | undefined,
  ): Promise<AcceptedInviteDto> {
    // Validated first: an invalid link must not create a guest.
    const invite = await this.invites.findValid(token);

    let issued: AuthResponse | undefined;
    let userId: string;
    let displayName: string;
    if (auth === undefined) {
      if (body.displayName === undefined) {
        throw new AppError(
          'VALIDATION_FAILED',
          'displayName is required without a session',
          { issues: [{ path: 'displayName', message: 'Required' }] },
        );
      }
      // ASSUMPTION: the guest is created before the admission (two steps). If the
      // admission fails (room full, closed), the guest stays without a room and
      // is never returned: the inactive guest purge removes it.
      issued = await this.auth.createGuest(body.displayName);
      userId = issued.user.id;
      displayName = body.displayName;
    } else {
      userId = auth.userId;
      displayName =
        body.displayName ?? (await this.loadUser(auth.userId)).displayName;
    }

    const admitted = await this.prisma.$transaction((tx) =>
      this.membership.admit(tx, {
        roomId: invite.roomId,
        userId,
        displayName,
        joinMethod: 'INVITE_LINK',
        inviteId: invite.inviteId,
      }),
    );
    await this.publishAdmission(invite.roomId, admitted);
    return {
      ...(await this.joined(invite.roomId, admitted.participant)),
      ...(issued === undefined ? {} : { auth: issued }),
    };
  }

  async rejoin(roomId: string, userId: string): Promise<JoinedRoomDto> {
    const admitted = await this.prisma.$transaction((tx) =>
      this.membership.rejoin(tx, roomId, userId),
    );
    await this.publishAdmission(roomId, admitted);
    return this.joined(roomId, admitted.participant);
  }

  // -------------------------------------------------------------------------
  //  Reading
  // -------------------------------------------------------------------------

  getRoom(roomId: string): Promise<RoomDto> {
    return this.roomDto(roomId);
  }

  async getResult(roomId: string): Promise<RoomResultDto> {
    const room = await this.roomDto(roomId);
    if (room.status === 'ACTIVE') {
      throw new AppError('ROOM_NOT_CLOSED', 'The room is still being played');
    }
    const row = await this.prisma.room.findUniqueOrThrow({
      where: { id: roomId },
      select: RESULT_SELECT,
    });
    return toRoomResultDto(room, row);
  }

  async listMine(
    userId: string,
    query: ListMyRoomsQuery,
  ): Promise<MyRoomsPageDto> {
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const cursor =
      query.cursor === undefined ? undefined : decodeCursor(query.cursor);

    // A removed participant has no access to anything, so no row of his is listed.
    const roomFilter: Prisma.RoomWhereInput | undefined =
      query.status === 'active'
        ? { status: 'ACTIVE' }
        : query.status === 'closed'
          ? { status: { not: 'ACTIVE' } }
          : undefined;
    const after: Prisma.RoomParticipantWhereInput | undefined =
      cursor === undefined
        ? undefined
        : {
            OR: [
              { joinedAt: { lt: new Date(cursor.t) } },
              { joinedAt: new Date(cursor.t), id: { lt: cursor.id } },
            ],
          };
    const where: Prisma.RoomParticipantWhereInput = {
      userId,
      status: { in: ['ACTIVE', 'LEFT'] },
      ...(roomFilter === undefined ? {} : { room: roomFilter }),
      ...(after === undefined ? {} : after),
    };

    const rows = await this.prisma.roomParticipant.findMany({
      where,
      include: PARTICIPATION_WITH_ROOM,
      orderBy: [{ joinedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map(toRoomSummaryDto),
      nextCursor:
        rows.length > limit && last !== undefined
          ? encodeCursor({ t: last.joinedAt.getTime(), id: last.id })
          : null,
    };
  }

  // -------------------------------------------------------------------------
  //  Leaving, removing, ending
  // -------------------------------------------------------------------------

  async leave(roomId: string, userId: string): Promise<void> {
    await this.leaveWith(roomId, userId, 'LEFT');
  }

  /** A human who stayed absent too long leaves the room (member.left, reason TIMEOUT). */
  async timeoutMember(roomId: string, participantId: string): Promise<void> {
    const row = await this.prisma.roomParticipant.findFirst({
      where: { id: participantId, roomId, kind: 'HUMAN', status: 'ACTIVE' },
      select: { userId: true },
    });
    if (row === null || row.userId === null) return;
    await this.leaveWith(roomId, row.userId, 'TIMEOUT');
  }

  async removeMember(
    roomId: string,
    hostParticipantId: string,
    targetId: string,
  ): Promise<void> {
    const removed = await this.prisma.$transaction((tx) =>
      this.membership.remove(tx, roomId, hostParticipantId, targetId),
    );
    await this.events.publish(roomId, [
      {
        type: 'MEMBER_REMOVED',
        participantId: removed.id,
        payload: { removedById: hostParticipantId },
      },
    ]);
  }

  async end(roomId: string, hostParticipantId: string): Promise<void> {
    await this.lifecycle.close(roomId, 'ENDED', hostParticipantId);
  }

  // -------------------------------------------------------------------------
  //  Host, bot
  // -------------------------------------------------------------------------

  /** The role of an absent host goes to a connected player. False when nothing changed. */
  async handOverHost(
    roomId: string,
    hostParticipantId: string,
    connectedIds: readonly string[],
  ): Promise<boolean> {
    const result = await this.prisma.$transaction((tx) =>
      this.membership.handOverHost(tx, roomId, hostParticipantId, connectedIds),
    );
    if (result === null) return false;
    await this.events.publish(roomId, [
      {
        type: 'HOST_CHANGED',
        participantId: result.next.id,
        payload: {
          previousHostId: result.previous.id,
          reason: 'HOST_TIMEOUT',
        },
      },
    ]);
    return true;
  }

  /** Seats the bot and announces it (member.joined, then bot.activated). */
  async seatBot(
    roomId: string,
    replacesParticipantId: string,
    zone: { cx: number; cy: number; radius: number },
  ): Promise<BotSeat> {
    const seating = await this.prisma.$transaction((tx) =>
      this.membership.activateBot(tx, roomId),
    );
    const { participant, outcome } = seating;
    if (outcome === 'unchanged') {
      return { participantId: participant.id, seated: false };
    }
    // ASSUMPTION: member.joined is also sent when the bot comes back (rejoined: true),
    // so that clients list it again.
    await this.events.publish(roomId, [
      this.joinedEvent(participant, outcome),
      {
        type: 'BOT_ACTIVATED',
        participantId: participant.id,
        payload: { replacesParticipantId, zone },
      },
    ]);
    return { participantId: participant.id, seated: true };
  }

  /** The bot leaves its seat. False when no bot was seated. */
  async dismissBot(
    roomId: string,
    reason: 'PLAYER_RETURNED' | 'PLAYER_LEFT',
  ): Promise<boolean> {
    const bot = await this.prisma.$transaction((tx) =>
      this.membership.deactivateBot(tx, roomId),
    );
    if (bot === null) return false;
    await this.events.publish(roomId, [
      { type: 'BOT_DEACTIVATED', participantId: bot.id, payload: { reason } },
    ]);
    return true;
  }

  // -------------------------------------------------------------------------
  //  Invites of a room
  // -------------------------------------------------------------------------

  async createInvite(
    roomId: string,
    hostParticipantId: string,
    body: CreateInviteBody,
  ): Promise<InviteDto> {
    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      select: { status: true },
    });
    if (room === null || room.status !== 'ACTIVE') {
      throw new AppError('ROOM_CLOSED', 'The room is closed');
    }
    return this.invites.create(roomId, hostParticipantId, body);
  }

  listInvites(roomId: string): Promise<InviteDto[]> {
    return this.invites.list(roomId);
  }

  revokeInvite(roomId: string, inviteId: string): Promise<void> {
    return this.invites.revoke(roomId, inviteId);
  }

  // -------------------------------------------------------------------------
  //  Internals
  // -------------------------------------------------------------------------

  private async leaveWith(
    roomId: string,
    userId: string,
    reason: 'LEFT' | 'TIMEOUT',
  ): Promise<void> {
    const result = await this.prisma.$transaction((tx) =>
      this.membership.leave(tx, roomId, userId),
    );
    if (!result.changed) return;

    const events: PendingEvent[] = [
      {
        type: 'MEMBER_LEFT',
        participantId: result.participant.id,
        payload: { reason },
      },
    ];
    if (result.newHost !== null) {
      events.push({
        type: 'HOST_CHANGED',
        participantId: result.newHost.id,
        payload: {
          previousHostId: result.participant.id,
          reason: reason === 'LEFT' ? 'HOST_LEFT' : 'HOST_TIMEOUT',
        },
      });
    }
    await this.events.publish(roomId, events);
  }

  /**
   * Creates the room and its host. The user row is locked, so two creations at
   * once cannot both pass the limit of hosted rooms. A collision of the random
   * code is retried with a new code, a few times.
   */
  private async insertRoom(
    userId: string,
    puzzleId: string,
    maxPlayers: number,
    hostName: string,
  ): Promise<{ roomId: string; participant: RoomParticipant }> {
    for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS; attempt += 1) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
          const hosted = await tx.roomParticipant.count({
            where: {
              userId,
              role: 'HOST',
              status: 'ACTIVE',
              room: { status: 'ACTIVE' },
            },
          });
          if (hosted >= MAX_HOSTED_ACTIVE_ROOMS) {
            throw new AppError(
              'TOO_MANY_ROOMS',
              `At most ${MAX_HOSTED_ACTIVE_ROOMS} active rooms per host`,
            );
          }
          const room = await tx.room.create({
            data: { code: generateRoomCode(), puzzleId, maxPlayers },
            select: { id: true },
          });
          const participant = await tx.roomParticipant.create({
            data: {
              roomId: room.id,
              userId,
              displayName: hostName,
              colorSlot: 0,
              joinMethod: 'CREATOR',
              role: 'HOST',
            },
          });
          return { roomId: room.id, participant };
        });
      } catch (error) {
        if (!isUniqueViolation(error) || attempt === MAX_CODE_ATTEMPTS) {
          throw error;
        }
      }
    }
    throw new Error('Could not draw a free room code');
  }

  private async discardRoom(roomId: string): Promise<void> {
    try {
      await this.prisma.room.delete({ where: { id: roomId } });
    } catch (err) {
      this.logger.error(
        { err, roomId },
        'Could not remove a half created room',
      );
    }
  }

  private async publishAdmission(
    roomId: string,
    admitted: Admitted,
  ): Promise<void> {
    if (admitted.outcome === 'unchanged') return;
    const { participant } = admitted;
    const events: PendingEvent[] = [
      this.joinedEvent(participant, admitted.outcome),
    ];
    if (admitted.becameHost) {
      events.push({
        type: 'HOST_CHANGED',
        participantId: participant.id,
        payload: { previousHostId: null, reason: 'NO_HOST' },
      });
    }
    await this.events.publish(roomId, events);
  }

  private joinedEvent(
    participant: RoomParticipant,
    outcome: 'created' | 'reactivated',
  ): PendingEvent {
    return {
      type: 'MEMBER_JOINED',
      participantId: participant.id,
      payload: {
        displayName: participant.displayName,
        colorSlot: participant.colorSlot,
        kind: participant.kind,
        joinMethod: participant.joinMethod,
        rejoined: outcome === 'reactivated',
      },
    };
  }

  private async joined(
    roomId: string,
    participant: RoomParticipant,
  ): Promise<JoinedRoomDto> {
    return {
      room: await this.roomDto(roomId),
      participant: toParticipantDto(participant),
    };
  }

  private async roomDto(roomId: string): Promise<RoomDto> {
    const room = await this.prisma.room.findUniqueOrThrow({
      where: { id: roomId },
      include: ROOM_WITH_MEMBERS,
    });
    return toRoomDto(room);
  }

  private async loadUser(userId: string): Promise<{ displayName: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { displayName: true, anonymizedAt: true },
    });
    if (user === null || user.anonymizedAt !== null) {
      throw new AppError('UNAUTHENTICATED', 'The user no longer exists');
    }
    return user;
  }
}
