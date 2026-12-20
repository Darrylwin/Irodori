import { AppError } from '../../common/errors.js';
import { paintCommandSchema } from '../../protocol/realtime.schemas.js';
import { parseCommand } from './parse-command.js';

const valid = {
  v: 1,
  opId: '3f2b8c1e-5d4a-4b6f-9a7e-1c2d3e4f5a6b',
  actionId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  cells: [[5, 2]],
};

function codeOf(payload: unknown): string | undefined {
  try {
    parseCommand(paintCommandSchema, payload);
  } catch (error) {
    return error instanceof AppError ? error.code : 'OTHER';
  }
  return undefined;
}

describe('parseCommand', () => {
  it('returns the validated message', () => {
    expect(parseCommand(paintCommandSchema, valid)).toEqual(valid);
  });

  it('answers UNSUPPORTED_VERSION for another numeric version', () => {
    expect(codeOf({ ...valid, v: 2 })).toBe('UNSUPPORTED_VERSION');
    expect(codeOf({ ...valid, v: 2, cells: 'broken' })).toBe(
      'UNSUPPORTED_VERSION',
    );
  });

  it('answers VALIDATION_FAILED for everything else', () => {
    expect(codeOf({ ...valid, v: '1' })).toBe('VALIDATION_FAILED');
    expect(codeOf({ ...valid, opId: 'x' })).toBe('VALIDATION_FAILED');
    expect(codeOf({ ...valid, extra: 1 })).toBe('VALIDATION_FAILED');
    expect(codeOf(null)).toBe('VALIDATION_FAILED');
    expect(codeOf('text')).toBe('VALIDATION_FAILED');
    expect(codeOf([valid])).toBe('VALIDATION_FAILED');
  });
});
