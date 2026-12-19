const BASE_MS = 1_000;
const MAX_MS = 30_000;

/** Delay before a room that failed to flush is tried again: 1 s, 2 s, 4 s... up to 30 s. */
export function backoffMs(failures: number): number {
  const exponent = Math.max(failures - 1, 0);
  return Math.min(BASE_MS * 2 ** exponent, MAX_MS);
}
