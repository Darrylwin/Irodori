import { z } from 'zod';
import { cellWriteSchema, luaArray } from '../common/script-replies.js';

export const PROTOCOL_VERSION = 1;

/** Names of the journal (stream and `room_events.type`). */
export const EVENT_TYPES = [
  'CELLS_PAINTED',
  'ACTION_UNDONE',
  'MEMBER_JOINED',
  'MEMBER_LEFT',
  'MEMBER_REMOVED',
  'HOST_CHANGED',
  'BOT_ACTIVATED',
  'BOT_DEACTIVATED',
  'ROOM_COMPLETED',
  'ROOM_ENDED',
  'ROOM_EXPIRED',
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

/** Names on the wire (REST and Socket.IO). */
export const EVENT_WIRE_NAMES = {
  CELLS_PAINTED: 'cells.painted',
  ACTION_UNDONE: 'action.undone',
  MEMBER_JOINED: 'member.joined',
  MEMBER_LEFT: 'member.left',
  MEMBER_REMOVED: 'member.removed',
  HOST_CHANGED: 'host.changed',
  BOT_ACTIVATED: 'bot.activated',
  BOT_DEACTIVATED: 'bot.deactivated',
  ROOM_COMPLETED: 'room.completed',
  ROOM_ENDED: 'room.ended',
  ROOM_EXPIRED: 'room.expired',
} as const satisfies Record<EventType, string>;

export type EventTypeWire = (typeof EVENT_WIRE_NAMES)[EventType];

export type DrawingEventType = 'CELLS_PAINTED' | 'ACTION_UNDONE';

/** Events that do not change the grid: the only ones that can be appended directly. */
export type AppendableEventType = Exclude<EventType, DrawingEventType>;

/** Status a room takes when it closes. */
export type ClosingStatus = 'COMPLETED' | 'ENDED' | 'EXPIRED';

export function toWireType(type: EventType): EventTypeWire {
  return EVENT_WIRE_NAMES[type];
}

export function isDrawingEvent(type: EventType): type is DrawingEventType {
  return type === 'CELLS_PAINTED' || type === 'ACTION_UNDONE';
}

/** The status that a closing event announces, undefined for every other event. */
export function closingStatusOf(type: EventType): ClosingStatus | undefined {
  switch (type) {
    case 'ROOM_COMPLETED':
      return 'COMPLETED';
    case 'ROOM_ENDED':
      return 'ENDED';
    case 'ROOM_EXPIRED':
      return 'EXPIRED';
    default:
      return undefined;
  }
}

/** Public event, broadcast and returned by the API. `payload.prev` never appears in it. */
export interface EventDto {
  v: typeof PROTOCOL_VERSION;
  type: EventTypeWire;
  seq: number;
  epoch: number;
  participantId: string | null;
  actionId: string | null;
  /** Milliseconds since the Unix epoch. */
  occurredAt: number;
  payload: Record<string, unknown>;
}

const storedEventSchema = z.strictObject({
  seq: z.number().int().positive(),
  epoch: z.number().int().nonnegative(),
  type: z.enum(EVENT_TYPES),
  participantId: z.string().nullable(),
  actionId: z.string().nullable(),
  occurredAt: z.number().int().nonnegative(),
  payload: z.record(z.string(), z.unknown()),
});

/** An event as the journal stores it (stream entry or `room_events` row), `prev` included. */
export type StoredEvent = z.output<typeof storedEventSchema>;

const storedDrawingPayloadSchema = z.object({
  cells: luaArray(cellWriteSchema),
  prev: luaArray(z.number().int()),
});

/** Cells written by a drawing event, whatever else its payload holds. */
export const drawingCellsSchema = z.object({
  cells: luaArray(cellWriteSchema),
});

/** Validates a stored event and normalizes the empty arrays that Lua encodes as {}. */
export function parseStoredEvent(candidate: unknown): StoredEvent {
  const event = storedEventSchema.parse(candidate);
  if (!isDrawingEvent(event.type)) return event;
  const { cells, prev } = storedDrawingPayloadSchema.parse(event.payload);
  return { ...event, payload: { ...event.payload, cells, prev } };
}

/** The journal keeps `prev` (the undo needs it), the wire never shows it. */
export function toEventDto(event: StoredEvent): EventDto {
  const payload = { ...event.payload };
  delete payload['prev'];
  return {
    v: PROTOCOL_VERSION,
    type: toWireType(event.type),
    seq: event.seq,
    epoch: event.epoch,
    participantId: event.participantId,
    actionId: event.actionId,
    occurredAt: event.occurredAt,
    payload,
  };
}
