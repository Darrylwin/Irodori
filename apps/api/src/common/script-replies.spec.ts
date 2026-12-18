import { z } from 'zod';
import { cellWriteSchema, luaArray } from './script-replies.js';

describe('luaArray', () => {
  const schema = luaArray(cellWriteSchema);

  it('keeps a real array', () => {
    expect(schema.parse([[1, 2]])).toEqual([[1, 2]]);
  });

  it('turns the empty object that Lua produces into an empty array', () => {
    expect(schema.parse({})).toEqual([]);
  });

  it('refuses an object that is not empty', () => {
    expect(schema.safeParse({ a: 1 }).success).toBe(false);
  });

  it('still validates the items', () => {
    expect(schema.safeParse([[1, 'x']]).success).toBe(false);
    expect(luaArray(z.number()).safeParse(['a']).success).toBe(false);
  });
});
