import type { EventDto } from './events.js';

export interface UserDto {
  id: string;
  kind: 'GUEST' | 'ACCOUNT';
  displayName: string;
  email: string | null;
}

export interface AuthResponse {
  user: UserDto;
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
}

export interface PaletteColorDto {
  number: number;
  hex: string;
  label: string | null;
}

export interface PuzzleDto {
  id: string;
  slug: string;
  version: number;
  title: string;
  description: string | null;
  tags: string[];
  difficulty: number;
  width: number;
  height: number;
  colorCount: number;
  paintableCells: number;
  palette: PaletteColorDto[];
  targetGrid: string;
  author: string;
  license: string;
  licenseUrl: string | null;
  sourceUrl: string | null;
  attribution: string | null;
}

export interface ParticipantDto {
  id: string;
  kind: 'HUMAN' | 'BOT';
  role: 'HOST' | 'PLAYER';
  status: 'ACTIVE' | 'LEFT' | 'REMOVED';
  displayName: string;
  colorSlot: number;
  joinedAt: string;
}

export interface RoomDto {
  id: string;
  code: string;
  mode: 'COLOR_BY_NUMBERS';
  status: 'ACTIVE' | 'COMPLETED' | 'ENDED' | 'EXPIRED';
  puzzleId: string;
  maxPlayers: number;
  correctCells: number;
  paintableCells: number;
  epoch: number;
  hostParticipantId: string | null;
  members: ParticipantDto[];
  createdAt: string;
  closedAt: string | null;
}

export interface RoomSummaryDto {
  id: string;
  status: RoomDto['status'];
  puzzle: { id: string; title: string; width: number; height: number };
  correctCells: number;
  paintableCells: number;
  memberCount: number;
  createdAt: string;
  closedAt: string | null;
}

export interface InviteDto {
  id: string;
  url?: string;
  expiresAt: string;
  revokedAt: string | null;
  maxUses: number | null;
  useCount: number;
  createdAt: string;
}

export interface InvitePreviewDto {
  puzzleTitle: string;
  memberCount: number;
  maxPlayers: number;
  status: RoomDto['status'];
}

export interface JoinedRoomDto {
  room: RoomDto;
  participant: ParticipantDto;
}

export interface AcceptedInviteDto extends JoinedRoomDto {
  auth?: AuthResponse;
}

export interface MyRoomsPageDto {
  items: RoomSummaryDto[];
  nextCursor: string | null;
}

export interface ParticipantStatsDto {
  participantId: string;
  displayName: string;
  kind: 'HUMAN' | 'BOT';
  colorSlot: number;
  cellsPainted: number;
  cellsCorrect: number;
  actions: number;
  undos: number;
}

export interface RoomResultDto {
  room: RoomDto;
  grid: string;
  correctCells: number;
  paintableCells: number;
  /** Null while the summary is not computed yet. */
  stats: ParticipantStatsDto[] | null;
  journalAvailable: boolean;
}

export interface TimelapseDto {
  /** Only cells.painted and action.undone, in the order of seq. */
  events: EventDto[];
  /** Pass it as `afterSeq` to read the next page, null at the end. */
  nextSeq: number | null;
}
