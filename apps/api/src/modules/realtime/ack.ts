import { toErrorResponse } from '../../common/error-mapper.js';
import type { ErrorAck } from '../../protocol/realtime.schemas.js';

export type AckFn = (payload: unknown) => void;

/** A client may emit without a callback: the third argument is then not a function. */
export function isAckFn(value: unknown): value is AckFn {
  return typeof value === 'function';
}

export function replier(value: unknown): AckFn {
  return isAckFn(value) ? value : () => undefined;
}

/** The same translation as the REST filter: no internal detail leaves the process. */
export function toErrorAck(error: unknown): {
  ack: ErrorAck;
  unexpected: boolean;
} {
  const { body, unexpected } = toErrorResponse(error);
  return {
    ack: {
      ok: false,
      code: body.error.code,
      message: body.error.message,
    },
    unexpected,
  };
}
