import { z } from 'zod';

/** One cell write: [cell index, color number]. */
export const cellWriteSchema = z.tuple([z.number().int(), z.number().int()]);
export type CellWrite = z.output<typeof cellWriteSchema>;

/**
 * Lua encodes an empty table as {} whatever it was meant to be, so an empty
 * array comes back from a script as an empty object. This accepts both forms
 * and always yields an array.
 */
export function luaArray<T extends z.ZodType>(item: T) {
  return z.union([
    z.array(item),
    z.strictObject({}).transform((): z.output<T>[] => []),
  ]);
}
