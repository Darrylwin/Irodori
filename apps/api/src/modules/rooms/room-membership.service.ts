import { Injectable } from '@nestjs/common';
import type { Prisma, RoomParticipant, RoomStatus } from '@prisma/client';
import { AppError } from '../../common/errors.js';
import {
  BOT_DISPLAY_NAME,
  firstFreeSlot,
  resolveDisplayName,
} from './display-name.js';

type Tx = Prisma.TransactionClient;

interface LockedRoom {
  status: RoomStatus;
  maxPlayers: number;
}

interface SeatedMember {
  kind: 'HUMAN' | 'BOT';
  role: 'HOST' | 'PLAYER';
  displayName: string;
  colorSlot: number;
}

export type AdmissionOutcome = 'created' | 'reactivated' | 'unchanged';

export interface Admitted {
  participant: RoomParticipant;
  outcome: AdmissionOutcome;
  becameHost: boolean;
}

export interface BotSeating {
  participant: RoomParticipant;
  outcome: AdmissionOutcome;
}

export interface HostHandOver {
  previous: RoomParticipant;
  next: RoomParticipant;
}

export interface AdmitInput {
  roomId: string;
  userId: string;
  displayName: string;
  joinMethod: 'INVITE_LINK' | 'ROOM_CODE';
  inviteId?: string;
}

export interface LeaveResult {
  participant: RoomParticipant;
  changed: boolean;
  newHost: RoomParticipant | null;
}

const closedRoom = () => new AppError('ROOM_CLOSED', 'The room is closed');

/**
 * Every change of the members of a room, inside a transaction supplied by the
 * caller. Each method starts by locking the room row (SELECT ... FOR UPDATE),
 * so two arrivals can never both take the last seat. No Redis call happens
 * here: the caller appends the events once the transaction committed.
 */
@Injectable()
export class RoomMembershipService {
  /** A new arrival: the first admission of a user, or the return of a known one. */
  async admit(tx: Tx, input: AdmitInput): Promise<Admitted> {
    const room = await this.lockOpenRoom(tx, input.roomId);

    // ASSUMPTION: a user who is already a member and comes by code or link is a
    // return: same row, no invite use counted, REMOVED stays refused.
    const existing = await tx.roomParticipant.findUnique({
      where: {
        roomId_userId: { roomId: input.roomId, userId: input.userId },
      },
    });
    if (existing !== null) return this.comeBack(tx, room, existing);

    const active = await this.activeMembers(tx, input.roomId);
    this.assertSeat(room, active);
    if (input.inviteId !== undefined) {
      await this.consumeInvite(tx, input.inviteId);
    }

    // ASSUMPTION: a room without active host gives the role to whoever arrives.
    const becameHost = !active.some((member) => member.role === 'HOST');
    const participant = await tx.roomParticipant.create({
      data: {
        roomId: input.roomId,
        userId: input.userId,
        displayName: resolveDisplayName(input.displayName, lowerNames(active)),
        colorSlot: firstFreeSlot(active.map((member) => member.colorSlot)),
        joinMethod: input.joinMethod,
        role: becameHost ? 'HOST' : 'PLAYER',
        ...(input.inviteId === undefined ? {} : { inviteId: input.inviteId }),
      },
    });
    return { participant, outcome: 'created', becameHost };
  }

  async rejoin(tx: Tx, roomId: string, userId: string): Promise<Admitted> {
    const room = await this.lockOpenRoom(tx, roomId);
    const existing = await tx.roomParticipant.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    if (existing === null) {
      throw new AppError('NOT_A_MEMBER', 'You are not a member of this room');
    }
    return this.comeBack(tx, room, existing);
  }

  /**
   * The leaver is demoted in the same statement that sets LEFT (the database
   * refuses a host who is not ACTIVE), then the role goes to the successor.
   */
  async leave(tx: Tx, roomId: string, userId: string): Promise<LeaveResult> {
    await this.lockOpenRoom(tx, roomId);
    const member = await tx.roomParticipant.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    if (member === null) {
      throw new AppError('NOT_A_MEMBER', 'You are not a member of this room');
    }
    if (member.status === 'REMOVED') {
      throw new AppError(
        'REMOVED_FROM_ROOM',
        'You were removed from this room',
      );
    }
    if (member.status === 'LEFT') {
      return { participant: member, changed: false, newHost: null };
    }

    const participant = await tx.roomParticipant.update({
      where: { id: member.id },
      data: { status: 'LEFT', leftAt: new Date(), role: 'PLAYER' },
    });
    const newHost =
      member.role === 'HOST' ? await this.transferHost(tx, roomId) : null;
    return { participant, changed: true, newHost };
  }

  async remove(
    tx: Tx,
    roomId: string,
    hostId: string,
    targetId: string,
  ): Promise<RoomParticipant> {
    await this.lockOpenRoom(tx, roomId);

    // The role was read by the guard before the lock: check it again.
    const host = await tx.roomParticipant.findFirst({
      where: { id: hostId, roomId, role: 'HOST', status: 'ACTIVE' },
      select: { id: true },
    });
    if (host === null) {
      throw new AppError('FORBIDDEN', 'Only the host can do this');
    }

    const target = await tx.roomParticipant.findFirst({
      where: { id: targetId, roomId },
    });
    if (target === null) {
      throw new AppError('NOT_FOUND', 'The participant does not exist');
    }
    if (target.kind === 'BOT') {
      throw new AppError('FORBIDDEN', 'The bot cannot be removed');
    }
    if (target.id === hostId) {
      throw new AppError(
        'FORBIDDEN',
        'The host cannot remove himself: leave instead',
      );
    }
    // ASSUMPTION: only an ACTIVE member can be removed.
    if (target.status !== 'ACTIVE') {
      throw new AppError('NOT_FOUND', 'The participant does not exist');
    }

    return tx.roomParticipant.update({
      where: { id: target.id },
      data: { status: 'REMOVED', leftAt: new Date(), removedById: hostId },
    });
  }

  /**
   * ASSUMPTION: the successor of a host who leaves is the ACTIVE human who
   * joined first. No candidate: the room stays without host until someone comes.
   */
  async transferHost(tx: Tx, roomId: string): Promise<RoomParticipant | null> {
    const successor = await tx.roomParticipant.findFirst({
      where: { roomId, kind: 'HUMAN', status: 'ACTIVE', role: 'PLAYER' },
      orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    });
    if (successor === null) return null;
    return tx.roomParticipant.update({
      where: { id: successor.id },
      data: { role: 'HOST' },
    });
  }

  /**
   * The bot takes a seat that is not counted in max_players. One row per room,
   * reused at every activation (the database allows a single one).
   */
  async activateBot(tx: Tx, roomId: string): Promise<BotSeating> {
    await this.lockOpenRoom(tx, roomId);
    const existing = await tx.roomParticipant.findFirst({
      where: { roomId, kind: 'BOT' },
    });
    if (existing?.status === 'ACTIVE') {
      return { participant: existing, outcome: 'unchanged' };
    }

    const used = (await this.activeMembers(tx, roomId)).map(
      (member) => member.colorSlot,
    );
    if (existing === null) {
      const participant = await tx.roomParticipant.create({
        data: {
          roomId,
          userId: null,
          kind: 'BOT',
          role: 'PLAYER',
          displayName: BOT_DISPLAY_NAME,
          colorSlot: firstFreeSlot(used),
          joinMethod: 'BOT',
        },
      });
      return { participant, outcome: 'created' };
    }
    const participant = await tx.roomParticipant.update({
      where: { id: existing.id },
      data: {
        status: 'ACTIVE',
        leftAt: null,
        lastSeenAt: new Date(),
        colorSlot: used.includes(existing.colorSlot)
          ? firstFreeSlot(used)
          : existing.colorSlot,
      },
    });
    return { participant, outcome: 'reactivated' };
  }

  /** The seated bot leaves. Null when no bot is seated. */
  async deactivateBot(tx: Tx, roomId: string): Promise<RoomParticipant | null> {
    await this.lockOpenRoom(tx, roomId);
    const bot = await tx.roomParticipant.findFirst({
      where: { roomId, kind: 'BOT', status: 'ACTIVE' },
    });
    if (bot === null) return null;
    return tx.roomParticipant.update({
      where: { id: bot.id },
      data: { status: 'LEFT', leftAt: new Date() },
    });
  }

  /**
   * The host was absent too long: the role goes to the human, among the
   * connected `candidateIds`, who joined the room first (the presence does not
   * keep the instant of a connection). The old host stays a player. Null when
   * the host changed meanwhile or nobody qualifies.
   */
  async handOverHost(
    tx: Tx,
    roomId: string,
    hostId: string,
    candidateIds: readonly string[],
  ): Promise<HostHandOver | null> {
    await this.lockOpenRoom(tx, roomId);
    const host = await tx.roomParticipant.findFirst({
      where: { id: hostId, roomId, role: 'HOST', status: 'ACTIVE' },
    });
    if (host === null) return null;
    const next = await tx.roomParticipant.findFirst({
      where: {
        roomId,
        id: { in: Array.from(candidateIds) },
        kind: 'HUMAN',
        status: 'ACTIVE',
        role: 'PLAYER',
      },
      orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    });
    if (next === null) return null;

    // The old host is demoted first: the database allows a single active host.
    const previous = await tx.roomParticipant.update({
      where: { id: host.id },
      data: { role: 'PLAYER' },
    });
    const promoted = await tx.roomParticipant.update({
      where: { id: next.id },
      data: { role: 'HOST' },
    });
    return { previous, next: promoted };
  }

  private async lockOpenRoom(tx: Tx, roomId: string): Promise<LockedRoom> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM rooms WHERE id = ${roomId}::uuid FOR UPDATE`;
    if (locked.length === 0) {
      throw new AppError('NOT_FOUND', 'The room does not exist');
    }
    const room = await tx.room.findUniqueOrThrow({
      where: { id: roomId },
      select: { status: true, maxPlayers: true },
    });
    if (room.status !== 'ACTIVE') throw closedRoom();
    return room;
  }

  private activeMembers(tx: Tx, roomId: string): Promise<SeatedMember[]> {
    return tx.roomParticipant.findMany({
      where: { roomId, status: 'ACTIVE' },
      select: { kind: true, role: true, displayName: true, colorSlot: true },
    });
  }

  private assertSeat(room: LockedRoom, active: readonly SeatedMember[]): void {
    const humans = active.filter((member) => member.kind === 'HUMAN').length;
    if (humans >= room.maxPlayers) {
      throw new AppError('ROOM_FULL', 'The room is full');
    }
  }

  /** Counts one use, but only while the invite is valid: zero rows means INVITE_INVALID. */
  private async consumeInvite(tx: Tx, inviteId: string): Promise<void> {
    const updated = await tx.$executeRaw`
      UPDATE room_invites
      SET use_count = use_count + 1, last_used_at = now()
      WHERE id = ${inviteId}::uuid
        AND revoked_at IS NULL
        AND expires_at > now()
        AND (max_uses IS NULL OR use_count < max_uses)`;
    if (updated === 0) {
      throw new AppError('INVITE_INVALID', 'The invitation is not valid');
    }
  }

  /** The return of a member: a REMOVED one never comes back. */
  private async comeBack(
    tx: Tx,
    room: LockedRoom,
    existing: RoomParticipant,
  ): Promise<Admitted> {
    if (existing.status === 'REMOVED') {
      throw new AppError(
        'REMOVED_FROM_ROOM',
        'You were removed from this room',
      );
    }
    if (existing.status === 'ACTIVE') {
      return { participant: existing, outcome: 'unchanged', becameHost: false };
    }

    const active = await this.activeMembers(tx, existing.roomId);
    this.assertSeat(room, active);

    // The old slot may have been taken meanwhile: the unique index would refuse
    // the return, so a free one is given in the same statement.
    const usedSlots = active.map((member) => member.colorSlot);
    const colorSlot = usedSlots.includes(existing.colorSlot)
      ? firstFreeSlot(usedSlots)
      : existing.colorSlot;
    const becameHost = !active.some((member) => member.role === 'HOST');

    const participant = await tx.roomParticipant.update({
      where: { id: existing.id },
      data: {
        status: 'ACTIVE',
        leftAt: null,
        lastSeenAt: new Date(),
        colorSlot,
        displayName: resolveDisplayName(
          existing.displayName,
          lowerNames(active),
        ),
        role: becameHost ? 'HOST' : 'PLAYER',
      },
    });
    return { participant, outcome: 'reactivated', becameHost };
  }
}

function lowerNames(members: readonly SeatedMember[]): Set<string> {
  return new Set(members.map((member) => member.displayName.toLowerCase()));
}
