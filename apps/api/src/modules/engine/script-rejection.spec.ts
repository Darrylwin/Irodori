import { AppError } from '../../common/errors.js';
import { rejectionToError } from './script-rejection.js';

describe('rejectionToError', () => {
  it.each([
    'ROOM_CLOSED',
    'VALIDATION_FAILED',
    'CELL_NOT_PAINTABLE',
    'NOTHING_TO_UNDO',
  ])('turns %s into an AppError with the same code', (code) => {
    const error = rejectionToError(code);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code });
  });

  it('turns an unknown code into an ordinary error', () => {
    const error = rejectionToError('SOMETHING_ELSE');
    expect(error).not.toBeInstanceOf(AppError);
    expect(error.message).toContain('SOMETHING_ELSE');
  });

  it('does not accept a valid error code that scripts never return', () => {
    expect(rejectionToError('ROOM_FULL')).not.toBeInstanceOf(AppError);
  });
});
