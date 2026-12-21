import { describe, expect, it } from 'vitest';
import { difficultyOf } from './difficulty.js';

describe('difficultyOf', () => {
  it.each([
    [144, 3, 1],
    [256, 10, 2],
    [400, 14, 3],
    [1_500, 9, 2],
    [2_304, 12, 3],
    [3_000, 14, 5],
    [4_096, 16, 5],
  ])('%i cells and %i colors give %i', (cells, colors, expected) => {
    expect(difficultyOf(cells, colors)).toBe(expected);
  });
});
