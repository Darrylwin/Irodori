/** Set of the rooms whose live state is in Redis. */
export const ACTIVE_ROOMS_KEY = 'rooms:active';

/** Consumer group that copies the event stream to PostgreSQL. */
export const PERSIST_GROUP = 'persist';

const SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;

/** Every id that ends up in a key is checked: a colon or a brace would let a key escape its namespace. */
function segment(label: string, value: string): string {
  if (!SEGMENT.test(value)) {
    throw new Error(
      `Invalid ${label} for a Redis key: ${JSON.stringify(value)}`,
    );
  }
  return value;
}

/**
 * Keys of one room. The room id sits between braces, so all of them share the
 * same hash slot (compatible with Redis Cluster).
 */
export function roomKeys(roomId: string) {
  const base = `room:{${segment('room id', roomId)}}`;
  return {
    meta: `${base}:meta`,
    grid: `${base}:grid`,
    target: `${base}:target`,
    cellSeq: `${base}:cellseq`,
    events: `${base}:events`,
    /** ZSET: member = participant id, score = the instant (ms) the presence expires. */
    presence: `${base}:presence`,
    /** HASH: participant id to the instant (ms) its absence started. */
    absent: `${base}:absent`,
    acts: (participantId: string) =>
      `${base}:acts:${segment('participant id', participantId)}`,
    act: (participantId: string, actionId: string) =>
      `${base}:act:${segment('participant id', participantId)}:${segment('action id', actionId)}`,
    /** Prefix of the gesture keys of a participant, used by the undo script. */
    actPrefix: (participantId: string) =>
      `${base}:act:${segment('participant id', participantId)}:`,
    last: (participantId: string) =>
      `${base}:last:${segment('participant id', participantId)}`,
    op: (participantId: string, opId: string) =>
      `${base}:op:${segment('participant id', participantId)}:${segment('op id', opId)}`,
    /**
     * Glob patterns of every key that belongs to a participant of the room
     * (undo stack, gestures, last cell, command memory). A rebuild removes them.
     */
    participantPatterns: () => [
      `${base}:acts:*`,
      `${base}:act:*`,
      `${base}:last:*`,
      `${base}:op:*`,
    ],
  };
}

export type RoomKeys = ReturnType<typeof roomKeys>;
