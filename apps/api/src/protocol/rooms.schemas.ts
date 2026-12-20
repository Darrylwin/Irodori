import { z } from 'zod';
import { displayNameSchema } from './auth.schemas.js';

/** Crockford base32 without I, L, O, U. */
export const ROOM_CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{6}$/;
export const MAX_ROOM_PLAYERS = 5;

// ASSUMPTION: bounds that the specification does not give (invite uses, page sizes).
const MAX_INVITE_USES = 1000;
const MAX_PAGE_SIZE = 50;
export const MAX_TIMELAPSE_EVENTS = 2_000;
// The seq column is a 32 bit integer.
const MAX_SEQ = 2_147_483_647;

export const uuidParamSchema = z.uuid();

export const createRoomBodySchema = z.strictObject({
  puzzleId: z.uuid(),
  maxPlayers: z.number().int().min(1).max(MAX_ROOM_PLAYERS).optional(),
});

export const joinRoomBodySchema = z.strictObject({
  code: z
    .string()
    .transform((value) => value.trim().toUpperCase())
    .pipe(
      z
        .string()
        .regex(
          ROOM_CODE_PATTERN,
          'must be 6 characters of the room code alphabet',
        ),
    ),
});

// The default makes a request without body valid: every field is optional.
export const createInviteBodySchema = z
  .strictObject({
    expiresInHours: z.number().int().min(1).optional(),
    maxUses: z.number().int().min(1).max(MAX_INVITE_USES).optional(),
  })
  .default({});

export const acceptInviteBodySchema = z
  .strictObject({ displayName: displayNameSchema.optional() })
  .default({});

export const listMyRoomsQuerySchema = z.strictObject({
  status: z.enum(['active', 'closed']).optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z
    .string()
    .regex(/^\d+$/, 'must be an integer')
    .transform((value) => Number(value))
    .pipe(z.number().int().min(1).max(MAX_PAGE_SIZE))
    .optional(),
});

export const timelapseQuerySchema = z.strictObject({
  afterSeq: z
    .string()
    .regex(/^\d+$/, 'must be an integer')
    .transform((value) => Number(value))
    .pipe(z.number().int().min(0).max(MAX_SEQ))
    .optional(),
  limit: z
    .string()
    .regex(/^\d+$/, 'must be an integer')
    .transform((value) => Number(value))
    .pipe(z.number().int().min(1).max(MAX_TIMELAPSE_EVENTS))
    .optional(),
});

export type CreateRoomBody = z.output<typeof createRoomBodySchema>;
export type JoinRoomBody = z.output<typeof joinRoomBodySchema>;
export type CreateInviteBody = z.output<typeof createInviteBodySchema>;
export type AcceptInviteBody = z.output<typeof acceptInviteBodySchema>;
export type ListMyRoomsQuery = z.output<typeof listMyRoomsQuerySchema>;
export type TimelapseQuery = z.output<typeof timelapseQuerySchema>;
