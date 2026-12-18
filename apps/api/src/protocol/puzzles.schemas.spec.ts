import {
  listPuzzlesQuerySchema,
  puzzleIdParamSchema,
} from './puzzles.schemas.js';

describe('listPuzzlesQuerySchema', () => {
  it('accepts an empty query', () => {
    expect(listPuzzlesQuerySchema.parse({})).toEqual({});
  });

  it('turns difficulty into a number', () => {
    expect(listPuzzlesQuerySchema.parse({ difficulty: '3' })).toEqual({
      difficulty: 3,
    });
  });

  it('keeps the tag as it is, without changing its case', () => {
    expect(listPuzzlesQuerySchema.parse({ tag: 'Animal' })).toEqual({
      tag: 'Animal',
    });
  });

  it('accepts both filters together', () => {
    expect(
      listPuzzlesQuerySchema.parse({ difficulty: '2', tag: 'forme' }),
    ).toEqual({ difficulty: 2, tag: 'forme' });
  });

  it.each(['0', '6', '-1', '1.5', 'abc', '', ' 3', '03', '1e0'])(
    'refuses the difficulty %j',
    (difficulty) => {
      expect(listPuzzlesQuerySchema.safeParse({ difficulty }).success).toBe(
        false,
      );
    },
  );

  it.each([[['1']], [['1', '2']]])(
    'refuses a repeated difficulty %j',
    (difficulty) => {
      expect(listPuzzlesQuerySchema.safeParse({ difficulty }).success).toBe(
        false,
      );
    },
  );

  it('refuses an empty tag, a tag above 32 characters and a repeated tag', () => {
    expect(listPuzzlesQuerySchema.safeParse({ tag: '' }).success).toBe(false);
    expect(
      listPuzzlesQuerySchema.safeParse({ tag: 'x'.repeat(33) }).success,
    ).toBe(false);
    expect(
      listPuzzlesQuerySchema.safeParse({ tag: 'x'.repeat(32) }).success,
    ).toBe(true);
    expect(listPuzzlesQuerySchema.safeParse({ tag: ['a', 'b'] }).success).toBe(
      false,
    );
  });

  it('refuses an unknown parameter', () => {
    expect(listPuzzlesQuerySchema.safeParse({ page: '2' }).success).toBe(false);
  });
});

describe('puzzleIdParamSchema', () => {
  it('accepts a UUID v4 and a UUID v7', () => {
    expect(
      puzzleIdParamSchema.safeParse('3f2b8c1e-5d4a-4b6f-9a7e-1c2d3e4f5a6b')
        .success,
    ).toBe(true);
    expect(
      puzzleIdParamSchema.safeParse('0192f0c2-7a3e-7d11-9c1b-5d1e0b7a1f00')
        .success,
    ).toBe(true);
  });

  it.each(['', 'not-a-uuid', '123', '3f2b8c1e5d4a4b6f9a7e1c2d3e4f5a6b'])(
    'refuses %j',
    (value) => {
      expect(puzzleIdParamSchema.safeParse(value).success).toBe(false);
    },
  );
});
