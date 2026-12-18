import { AppError, type ErrorCode } from '../../common/errors.js';

const REJECTION_CODES = [
  'ROOM_CLOSED',
  'VALIDATION_FAILED',
  'CELL_NOT_PAINTABLE',
  'NOTHING_TO_UNDO',
] as const satisfies readonly ErrorCode[];

/**
 * A rejection that a script can legitimately return becomes an AppError.
 * Any other code is a bug (script and engine disagree), so it is an ordinary error.
 */
export function rejectionToError(code: string): Error {
  const known = REJECTION_CODES.find((candidate) => candidate === code);
  if (known === undefined) {
    return new Error(`Unknown script rejection code: ${code}`);
  }
  return new AppError(known, `The command was rejected: ${known}`);
}
