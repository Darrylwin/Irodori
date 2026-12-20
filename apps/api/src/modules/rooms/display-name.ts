const MAX_NAME_LENGTH = 24;
const COLOR_SLOTS = 16;
const MAX_SUFFIX = 1000;

/** Display name of the bot of every room. */
export const BOT_DISPLAY_NAME = 'Bot Irodori';

/** Names that a human cannot take in a room, compared in lowercase. */
export const RESERVED_NAMES: ReadonlySet<string> = new Set([
  BOT_DISPLAY_NAME.toLowerCase(),
]);

/**
 * `taken` holds the lowercase names of the ACTIVE participants. A name that is
 * taken, or reserved, gets the suffix 2, 3... and the base is cut first so the
 * result never exceeds 24 characters (the SQL constraint counts characters).
 */
export function resolveDisplayName(
  base: string,
  taken: ReadonlySet<string>,
): string {
  const isFree = (candidate: string) => {
    const key = candidate.toLowerCase();
    return !taken.has(key) && !RESERVED_NAMES.has(key);
  };
  if (isFree(base)) return base;

  for (let n = 2; n < MAX_SUFFIX; n += 1) {
    const suffix = String(n);
    const root = Array.from(base)
      .slice(0, MAX_NAME_LENGTH - suffix.length)
      .join('')
      .trimEnd();
    const candidate = `${root}${suffix}`;
    if (isFree(candidate)) return candidate;
  }
  throw new Error(`No free display name found for ${JSON.stringify(base)}`);
}

/** Smallest color slot (0 to 15) that nobody uses. */
export function firstFreeSlot(used: Iterable<number>): number {
  const taken = new Set(used);
  for (let slot = 0; slot < COLOR_SLOTS; slot += 1) {
    if (!taken.has(slot)) return slot;
  }
  throw new Error('No color slot left');
}
