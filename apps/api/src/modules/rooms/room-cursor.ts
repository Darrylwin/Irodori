import { z } from 'zod';
import { AppError } from '../../common/errors.js';

const cursorSchema = z.strictObject({
  /** joinedAt of the last row of the page, in milliseconds. */
  t: z.number().int().nonnegative(),
  id: z.uuid(),
});

export type RoomCursor = z.output<typeof cursorSchema>;

export function encodeCursor(cursor: RoomCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeCursor(raw: string): RoomCursor {
  try {
    const json: unknown = JSON.parse(
      Buffer.from(raw, 'base64url').toString('utf8'),
    );
    return cursorSchema.parse(json);
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Invalid request', {
      issues: [{ path: 'cursor', message: 'invalid cursor' }],
    });
  }
}
