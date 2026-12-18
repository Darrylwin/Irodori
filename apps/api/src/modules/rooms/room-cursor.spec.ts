import { AppError } from '../../common/errors.js';
import { decodeCursor, encodeCursor } from './room-cursor.js';

const cursor = {
  t: 1_700_000_000_000,
  id: '0192f0c2-7a3e-7d11-9c1b-5d1e0b7a1f00',
};

describe('room cursor', () => {
  it('round trips', () => {
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it('is url safe', () => {
    expect(encodeCursor(cursor)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it.each([
    'garbage',
    Buffer.from('not json').toString('base64url'),
    Buffer.from(JSON.stringify({ t: 'x', id: cursor.id })).toString(
      'base64url',
    ),
    Buffer.from(JSON.stringify({ ...cursor, extra: 1 })).toString('base64url'),
    Buffer.from(JSON.stringify({ t: 1, id: 'nope' })).toString('base64url'),
  ])('refuses %j with VALIDATION_FAILED', (raw) => {
    expect(() => decodeCursor(raw)).toThrow(AppError);
    expect(() => decodeCursor(raw)).toThrow(/Invalid request/);
  });
});
