import type { Prisma } from '@prisma/client';
import type {
  ParticipantStatsDto,
  RoomDto,
  RoomResultDto,
} from '../../protocol/dto.js';
import { participantStatsSchema } from './room-stats.js';

/** What the result of a closed room needs, in one query. */
export const RESULT_SELECT = {
  journalPurgedAt: true,
  snapshots: {
    where: { reason: 'FINAL' },
    select: { grid: true, correctCells: true },
    take: 1,
  },
  participants: {
    select: {
      id: true,
      kind: true,
      displayName: true,
      colorSlot: true,
      stats: true,
    },
    orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.RoomSelect;

export type ResultRow = Prisma.RoomGetPayload<{
  select: typeof RESULT_SELECT;
}>;

type StatsRow = ResultRow['participants'][number];

/** Null while the summary of some participant is not computed yet. */
export function toParticipantStatsDtos(
  rows: readonly StatsRow[],
): ParticipantStatsDto[] | null {
  const stats: ParticipantStatsDto[] = [];
  for (const row of rows) {
    const parsed = participantStatsSchema.safeParse(row.stats);
    if (!parsed.success) return null;
    stats.push({
      participantId: row.id,
      displayName: row.displayName,
      kind: row.kind,
      colorSlot: row.colorSlot,
      ...parsed.data,
    });
  }
  return stats;
}

export function toRoomResultDto(room: RoomDto, row: ResultRow): RoomResultDto {
  const snapshot = row.snapshots[0];
  if (snapshot === undefined) {
    throw new Error(`Room ${room.id} is closed but has no FINAL snapshot`);
  }
  return {
    room,
    grid: snapshot.grid,
    correctCells: snapshot.correctCells,
    paintableCells: room.paintableCells,
    stats: toParticipantStatsDtos(row.participants),
    journalAvailable: row.journalPurgedAt === null,
  };
}
