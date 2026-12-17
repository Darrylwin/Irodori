import { HttpException } from '@nestjs/common';
import { AppError, type ErrorCode } from './errors.js';

export interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface ErrorResponse {
  status: number;
  body: ErrorBody;
  unexpected: boolean;
  retryAfterSeconds?: number;
}

function codeForHttpStatus(status: number): ErrorCode {
  switch (status) {
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 429:
      return 'RATE_LIMITED';
    default:
      return status >= 500 ? 'INTERNAL' : 'VALIDATION_FAILED';
  }
}

/**
 * Translates any thrown value into the REST error body.
 * Internal details never leave the process: unknown errors become a generic INTERNAL.
 */
export function toErrorResponse(exception: unknown): ErrorResponse {
  if (exception instanceof AppError) {
    const retryAfter = exception.details?.['retryAfterSeconds'];
    return {
      status: exception.httpStatus,
      body: {
        error: {
          code: exception.code,
          message: exception.message,
          ...(exception.details ? { details: exception.details } : {}),
        },
      },
      unexpected: exception.code === 'INTERNAL',
      ...(typeof retryAfter === 'number'
        ? { retryAfterSeconds: retryAfter }
        : {}),
    };
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const code = codeForHttpStatus(status);
    return {
      status,
      body: {
        error: {
          code,
          message:
            code === 'INTERNAL' ? 'Internal server error' : exception.message,
        },
      },
      unexpected: code === 'INTERNAL',
    };
  }

  return {
    status: 500,
    body: { error: { code: 'INTERNAL', message: 'Internal server error' } },
    unexpected: true,
  };
}
