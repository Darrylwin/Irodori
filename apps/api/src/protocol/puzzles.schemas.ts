import { z } from 'zod';

// ASSUMPTION: the tag filter is an exact, case sensitive match, bounded like
// the tags of a puzzle file (32 characters).
// ASSUMPTION: a repeated filter (an array in the query string) or an unknown
// query parameter is refused rather than silently ignored.
// The digit pattern (and not z.coerce) keeps "difficulty[]=3" out: coercion
// would turn the array ["3"] into 3.
export const listPuzzlesQuerySchema = z.strictObject({
  difficulty: z
    .string()
    .regex(/^[1-5]$/, 'must be an integer between 1 and 5')
    .transform((value) => Number(value))
    .optional(),
  tag: z.string().min(1).max(32).optional(),
});

export const puzzleIdParamSchema = z.uuid();

export type ListPuzzlesQuery = z.output<typeof listPuzzlesQuerySchema>;
