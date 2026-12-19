import { backoffMs } from './flush-backoff.js';

describe('backoffMs', () => {
  it('doubles from one second and stops at thirty', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 50].map(backoffMs)).toEqual([
      1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000,
    ]);
  });

  it('never goes below one second', () => {
    expect(backoffMs(0)).toBe(1_000);
  });
});
