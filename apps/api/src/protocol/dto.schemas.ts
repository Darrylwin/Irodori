import { z } from 'zod';
import type {
  AcceptedInviteDto,
  AuthResponse,
  InviteDto,
  InvitePreviewDto,
  JoinedRoomDto,
  MyRoomsPageDto,
  ParticipantStatsDto,
  PaletteColorDto,
  PuzzleDto,
  RoomResultDto,
  RoomSummaryDto,
  TimelapseDto,
  UserDto,
} from './dto.js';
import {
  eventDtoSchema,
  participantDtoSchema,
  roomDtoSchema,
} from './realtime.schemas.js';

/**
 * Response bodies of the REST API as zod schemas, for the generated OpenAPI
 * document. `satisfies` keeps each one equal to its interface in dto.ts.
 */

const roomStatus = z.enum(['ACTIVE', 'COMPLETED', 'ENDED', 'EXPIRED']);

export const userDtoSchema = z.strictObject({
  id: z.string(),
  kind: z.enum(['GUEST', 'ACCOUNT']),
  displayName: z.string(),
  email: z.string().nullable(),
}) satisfies z.ZodType<UserDto>;

export const authResponseSchema = z.strictObject({
  user: userDtoSchema,
  accessToken: z.string(),
  accessTokenExpiresAt: z.string(),
  refreshToken: z.string(),
}) satisfies z.ZodType<AuthResponse>;

const paletteColorSchema = z.strictObject({
  number: z.number().int(),
  hex: z.string(),
  label: z.string().nullable(),
}) satisfies z.ZodType<PaletteColorDto>;

export const puzzleDtoSchema = z.strictObject({
  id: z.string(),
  slug: z.string(),
  version: z.number().int(),
  title: z.string(),
  description: z.string().nullable(),
  tags: z.array(z.string()),
  difficulty: z.number().int(),
  width: z.number().int(),
  height: z.number().int(),
  colorCount: z.number().int(),
  paintableCells: z.number().int(),
  palette: z.array(paletteColorSchema),
  targetGrid: z.string(),
  author: z.string(),
  license: z.string(),
  licenseUrl: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  attribution: z.string().nullable(),
}) satisfies z.ZodType<PuzzleDto>;

export const puzzleListSchema = z.strictObject({
  items: z.array(puzzleDtoSchema),
});

export const joinedRoomSchema = z.strictObject({
  room: roomDtoSchema,
  participant: participantDtoSchema,
}) satisfies z.ZodType<JoinedRoomDto>;

export const acceptedInviteSchema = z.strictObject({
  room: roomDtoSchema,
  participant: participantDtoSchema,
  auth: authResponseSchema.optional(),
}) satisfies z.ZodType<AcceptedInviteDto>;

export const roomSummarySchema = z.strictObject({
  id: z.string(),
  status: roomStatus,
  puzzle: z.strictObject({
    id: z.string(),
    title: z.string(),
    width: z.number().int(),
    height: z.number().int(),
  }),
  correctCells: z.number().int(),
  paintableCells: z.number().int(),
  memberCount: z.number().int(),
  createdAt: z.string(),
  closedAt: z.string().nullable(),
}) satisfies z.ZodType<RoomSummaryDto>;

export const myRoomsPageSchema = z.strictObject({
  items: z.array(roomSummarySchema),
  nextCursor: z.string().nullable(),
}) satisfies z.ZodType<MyRoomsPageDto>;

export const inviteDtoSchema = z.strictObject({
  id: z.string(),
  url: z.string().optional(),
  expiresAt: z.string(),
  revokedAt: z.string().nullable(),
  maxUses: z.number().int().nullable(),
  useCount: z.number().int(),
  createdAt: z.string(),
}) satisfies z.ZodType<InviteDto>;

export const inviteListSchema = z.strictObject({
  items: z.array(inviteDtoSchema),
});

export const invitePreviewSchema = z.strictObject({
  puzzleTitle: z.string(),
  memberCount: z.number().int(),
  maxPlayers: z.number().int(),
  status: roomStatus,
}) satisfies z.ZodType<InvitePreviewDto>;

const participantStatsSchema = z.strictObject({
  participantId: z.string(),
  displayName: z.string(),
  kind: z.enum(['HUMAN', 'BOT']),
  colorSlot: z.number().int(),
  cellsPainted: z.number().int(),
  cellsCorrect: z.number().int(),
  actions: z.number().int(),
  undos: z.number().int(),
}) satisfies z.ZodType<ParticipantStatsDto>;

export const roomResultSchema = z.strictObject({
  room: roomDtoSchema,
  grid: z.string(),
  correctCells: z.number().int(),
  paintableCells: z.number().int(),
  stats: z.array(participantStatsSchema).nullable(),
  journalAvailable: z.boolean(),
}) satisfies z.ZodType<RoomResultDto>;

export const timelapseSchema = z.strictObject({
  events: z.array(eventDtoSchema),
  nextSeq: z.number().int().nullable(),
}) satisfies z.ZodType<TimelapseDto>;

export const healthSchema = z.strictObject({ status: z.literal('ok') });

export const readinessSchema = z.strictObject({
  status: z.enum(['ok', 'unavailable']),
  postgres: z.enum(['up', 'down']),
  redis: z.enum(['up', 'down']),
});
