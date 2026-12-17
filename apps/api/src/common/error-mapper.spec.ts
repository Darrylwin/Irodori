import { BadRequestException, NotFoundException } from '@nestjs/common';
import { toErrorResponse } from './error-mapper.js';
import { AppError } from './errors.js';

describe('toErrorResponse', () => {
  it('keeps the code, status and details of an AppError', () => {
    const result = toErrorResponse(
      new AppError('ROOM_FULL', 'No seat left', { max: 5 }),
    );
    expect(result).toEqual({
      status: 409,
      body: {
        error: {
          code: 'ROOM_FULL',
          message: 'No seat left',
          details: { max: 5 },
        },
      },
      unexpected: false,
    });
  });

  it('maps a Nest 404 to NOT_FOUND', () => {
    const result = toErrorResponse(new NotFoundException());
    expect(result.status).toBe(404);
    expect(result.body.error.code).toBe('NOT_FOUND');
    expect(result.unexpected).toBe(false);
  });

  it('maps a Nest 400 to VALIDATION_FAILED', () => {
    expect(toErrorResponse(new BadRequestException()).body.error.code).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('hides the message of an unknown error and flags it as unexpected', () => {
    const result = toErrorResponse(new Error('password=hunter2'));
    expect(result.status).toBe(500);
    expect(result.body.error).toEqual({
      code: 'INTERNAL',
      message: 'Internal server error',
    });
    expect(result.unexpected).toBe(true);
  });

  it('handles a thrown value that is not an Error', () => {
    expect(toErrorResponse('boom').body.error.code).toBe('INTERNAL');
  });

  it('exposes the retry delay of a rate limit', () => {
    const result = toErrorResponse(
      new AppError('RATE_LIMITED', 'Slow down', { retryAfterSeconds: 42 }),
    );
    expect(result.retryAfterSeconds).toBe(42);
    expect(result.status).toBe(429);
  });

  it('has no retry delay otherwise', () => {
    expect(
      toErrorResponse(new AppError('ROOM_FULL', 'Full')).retryAfterSeconds,
    ).toBeUndefined();
  });
});
