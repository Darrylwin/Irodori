import { z } from 'zod';
import { EVENT_WIRE_NAMES, PROTOCOL_VERSION } from './events.js';

const version = z.literal(PROTOCOL_VERSION);
const nonNegative = z.number().int().min(0);
const seqSchema = z.number().int().min(1);

// ---------------------------------------------------------------------------
//  Commands (client to server)
// ---------------------------------------------------------------------------

export const joinCommandSchema = z.strictObject({
  v: version,
  roomId: z.uuid(),
  lastSeq: nonNegative.optional(),
  epoch: nonNegative.optional(),
});

// The batch size limit (MAX_BATCH_CELLS) belongs to the engine, which reads it
// from the configuration. The 64 KB buffer of the socket bounds the message.
export const paintCommandSchema = z.strictObject({
  v: version,
  opId: z.uuid(),
  actionId: z.uuid(),
  cells: z.array(z.tuple([nonNegative, nonNegative])).min(1),
});

export const undoCommandSchema = z.strictObject({
  v: version,
  opId: z.uuid(),
});

export const leaveCommandSchema = z.strictObject({ v: version });

export const cursorCommandSchema = z.strictObject({
  v: version,
  i: nonNegative.nullable(),
});

export type JoinCommand = z.output<typeof joinCommandSchema>;
export type PaintCommandMessage = z.output<typeof paintCommandSchema>;
export type UndoCommandMessage = z.output<typeof undoCommandSchema>;

// ---------------------------------------------------------------------------
//  Broadcasts (server to client)
// ---------------------------------------------------------------------------

export const eventDtoSchema = z.strictObject({
  v: version,
  type: z.enum(EVENT_WIRE_NAMES),
  seq: seqSchema,
  epoch: nonNegative,
  participantId: z.string().nullable(),
  actionId: z.string().nullable(),
  occurredAt: nonNegative,
  payload: z.record(z.string(), z.unknown()),
});

export const presenceMessageSchema = z.strictObject({
  v: version,
  present: z.array(z.string()),
});

export const cursorMessageSchema = z.strictObject({
  v: version,
  participantId: z.string(),
  i: nonNegative.nullable(),
});

export type PresenceMessage = z.output<typeof presenceMessageSchema>;
export type CursorMessage = z.output<typeof cursorMessageSchema>;

// ---------------------------------------------------------------------------
//  Acknowledgements
// ---------------------------------------------------------------------------

export const participantDtoSchema = z.strictObject({
  id: z.string(),
  kind: z.enum(['HUMAN', 'BOT']),
  role: z.enum(['HOST', 'PLAYER']),
  status: z.enum(['ACTIVE', 'LEFT', 'REMOVED']),
  displayName: z.string(),
  colorSlot: nonNegative,
  joinedAt: z.string(),
});

export const roomDtoSchema = z.strictObject({
  id: z.string(),
  code: z.string(),
  mode: z.literal('COLOR_BY_NUMBERS'),
  status: z.enum(['ACTIVE', 'COMPLETED', 'ENDED', 'EXPIRED']),
  puzzleId: z.string(),
  maxPlayers: nonNegative,
  correctCells: nonNegative,
  paintableCells: nonNegative,
  epoch: nonNegative,
  hostParticipantId: z.string().nullable(),
  members: z.array(participantDtoSchema),
  createdAt: z.string(),
  closedAt: z.string().nullable(),
});

export const errorAckSchema = z.strictObject({
  ok: z.literal(false),
  code: z.string(),
  message: z.string(),
});

export const joinSuccessSchema = z.strictObject({
  ok: z.literal(true),
  participantId: z.string(),
  epoch: nonNegative,
  seq: nonNegative,
  mode: z.enum(['delta', 'full']),
  /** Present when mode is "full". */
  grid: z.string().optional(),
  /** Present when mode is "delta": the events after lastSeq, in order. */
  events: z.array(eventDtoSchema).optional(),
  room: roomDtoSchema,
  present: z.array(z.string()),
});

export const paintSuccessSchema = z.strictObject({
  ok: z.literal(true),
  seq: seqSchema.nullable(),
});

export const undoSuccessSchema = z.strictObject({
  ok: z.literal(true),
  seq: seqSchema,
  restored: nonNegative,
});

export const leaveSuccessSchema = z.strictObject({ ok: z.literal(true) });

export const joinAckSchema = z.union([joinSuccessSchema, errorAckSchema]);
export const paintAckSchema = z.union([paintSuccessSchema, errorAckSchema]);
export const undoAckSchema = z.union([undoSuccessSchema, errorAckSchema]);
export const leaveAckSchema = z.union([leaveSuccessSchema, errorAckSchema]);

export type ErrorAck = z.output<typeof errorAckSchema>;
export type JoinSuccessAck = z.output<typeof joinSuccessSchema>;
export type PaintSuccessAck = z.output<typeof paintSuccessSchema>;
export type UndoSuccessAck = z.output<typeof undoSuccessSchema>;
export type LeaveSuccessAck = z.output<typeof leaveSuccessSchema>;
export type JoinAck = z.output<typeof joinAckSchema>;
export type PaintAck = z.output<typeof paintAckSchema>;
export type UndoAck = z.output<typeof undoAckSchema>;
