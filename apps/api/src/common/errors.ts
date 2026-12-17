/** HTTP status of every error code. */
export const ERROR_HTTP_STATUS = {
  VALIDATION_FAILED: 400,
  UNSUPPORTED_VERSION: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  NOT_A_MEMBER: 403,
  REMOVED_FROM_ROOM: 403,
  NOT_FOUND: 404,
  CODE_INVALID: 404,
  EMAIL_TAKEN: 409,
  ROOM_FULL: 409,
  ROOM_CLOSED: 409,
  ROOM_NOT_CLOSED: 409,
  TOO_MANY_ROOMS: 409,
  INVITE_INVALID: 410,
  JOURNAL_PURGED: 410,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  // ASSUMPTION: real-time only codes are carried in socket acks, the specification
  // gives them no HTTP status. 409 (conflict with the current state) is used if
  // one ever crosses the REST filter.
  CELL_NOT_PAINTABLE: 409,
  NOTHING_TO_UNDO: 409,
  STALE_EPOCH: 409,
  NOT_JOINED: 409,
} as const;

export type ErrorCode = keyof typeof ERROR_HTTP_STATUS;

export class AppError extends Error {
  readonly httpStatus: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
    this.httpStatus = ERROR_HTTP_STATUS[code];
  }
}
