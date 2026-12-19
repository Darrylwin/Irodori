import { z } from 'zod';

export interface StreamEntry {
  id: string;
  /** Null when the entry was deleted from the stream while still pending. */
  fields: string[] | null;
}

// XREADGROUP: [[streamKey, [[id, [field, value, ...] | null], ...]]] or null.
const readReplySchema = z
  .array(
    z.tuple([
      z.string(),
      z.array(z.tuple([z.string(), z.array(z.string()).nullable()])),
    ]),
  )
  .nullable();

/** Validates the raw reply of XREADGROUP on one stream. */
export function parseReadReply(raw: unknown): StreamEntry[] {
  const reply = readReplySchema.parse(raw);
  if (reply === null) return [];
  return reply.flatMap(([, entries]) =>
    entries.map(([id, fields]) => ({ id, fields })),
  );
}
