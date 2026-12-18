/** Shape of the result of ioredis `exec()`: one [error, value]
 * pair per queued command, null if discarded. */
export type ExecResults = [error: Error | null, result: unknown][] | null;

/**
 * Unwraps the values of a transaction. A failed command does not reject exec()
 * by itself, so every pair is checked.
 */
export function execValues(results: ExecResults, label: string): unknown[] {
  if (results === null) {
    throw new Error(`${label}: the transaction was discarded`);
  }
  return results.map(([error, value]) => {
    if (error !== null) throw error;
    return value;
  });
}
