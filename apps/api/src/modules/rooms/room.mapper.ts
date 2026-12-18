import type { Prisma, RoomParticipant } from '@prisma/client';
import type {
  ParticipantDto,
  RoomDto,
  RoomSummaryDto,
} from '../../protocol/dto.js';

/** The room with its ACTIVE members and the size of its puzzle: one query. */
export const ROOM_WITH_MEMBERS = {
  puzzle: { select: { paintableCells: true } },
  participants: {
    where: { status: 'ACTIVE' },
    orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.RoomInclude;

export type RoomWithMembers = Prisma.RoomGetPayload<{
  include: typeof ROOM_WITH_MEMBERS;
}>;

/** "My rooms": the participation, its room, the puzzle and the count of seated humans. */
export const PARTICIPATION_WITH_ROOM = {
  room: {
    include: {
      puzzle: {
        select: {
          id: true,
          title: true,
          width: true,
          height: true,
          paintableCells: true,
        },
      },
      _count: {
        select: {
          participants: { where: { kind: 'HUMAN', status: 'ACTIVE' } },
        },
      },
    },
  },
} satisfies Prisma.RoomParticipantInclude;

export type ParticipationWithRoom = Prisma.RoomParticipantGetPayload<{
  include: typeof PARTICIPATION_WITH_ROOM;
}>;

export function toParticipantDto(participant: RoomParticipant): ParticipantDto {
  return {
    id: participant.id,
    kind: participant.kind,
    role: participant.role,
    status: participant.status,
    displayName: participant.displayName,
    colorSlot: participant.colorSlot,
    joinedAt: participant.joinedAt.toISOString(),
  };
}

export function toRoomDto(room: RoomWithMembers): RoomDto {
  return {
    id: room.id,
    code: room.code,
    mode: room.mode,
    status: room.status,
    puzzleId: room.puzzleId,
    maxPlayers: room.maxPlayers,
    correctCells: room.correctCells,
    paintableCells: room.puzzle.paintableCells,
    epoch: room.epoch,
    hostParticipantId:
      room.participants.find((member) => member.role === 'HOST')?.id ?? null,
    members: room.participants.map(toParticipantDto),
    createdAt: room.createdAt.toISOString(),
    closedAt: room.closedAt?.toISOString() ?? null,
  };
}

export function toRoomSummaryDto(row: ParticipationWithRoom): RoomSummaryDto {
  const { room } = row;
  return {
    id: room.id,
    status: room.status,
    puzzle: {
      id: room.puzzle.id,
      title: room.puzzle.title,
      width: room.puzzle.width,
      height: room.puzzle.height,
    },
    correctCells: room.correctCells,
    paintableCells: room.puzzle.paintableCells,
    memberCount: room._count.participants,
    createdAt: room.createdAt.toISOString(),
    closedAt: room.closedAt?.toISOString() ?? null,
  };
}
