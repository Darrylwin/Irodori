import type { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { PROTOCOL_VERSION } from '../../protocol/events.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates an incoming message. A numeric version other than the supported
 * one is UNSUPPORTED_VERSION, whatever else is wrong with the message.
 */
export function parseCommand<T extends z.ZodType>(
  schema: T,
  payload: unknown,
): z.output<T> {
  if (
    isRecord(payload) &&
    typeof payload['v'] === 'number' &&
    payload['v'] !== PROTOCOL_VERSION
  ) {
    throw new AppError(
      'UNSUPPORTED_VERSION',
      `Protocol version ${payload['v']} is not supported`,
    );
  }
  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new AppError('VALIDATION_FAILED', 'Invalid message', {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }
  return result.data;
}
