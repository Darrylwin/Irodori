export interface RoomPresenceView {
  /** The ACTIVE humans of the room. */
  activeHumans: ReadonlySet<string>;
  /** Everybody with a live connection. */
  present: ReadonlySet<string>;
  /** Start of the absence of the humans that are not connected. */
  absentSince: ReadonlyMap<string, number>;
}

/**
 * The human that the bot replaces: the one absent for the longest time, once
 * he has been absent for `graceMs`. Nobody when no human is connected: a bot
 * does not play alone.
 */
export function chooseReplaced(
  view: RoomPresenceView,
  now: number,
  graceMs: number,
): string | null {
  let connected = 0;
  for (const id of view.activeHumans) {
    if (view.present.has(id)) connected += 1;
  }
  if (connected === 0) return null;

  let chosen: string | null = null;
  let since = Number.POSITIVE_INFINITY;
  for (const id of view.activeHumans) {
    if (view.present.has(id)) continue;
    const start = view.absentSince.get(id);
    if (start === undefined || now - start < graceMs) continue;
    if (start < since || (start === since && chosen !== null && id < chosen)) {
      chosen = id;
      since = start;
    }
  }
  return chosen;
}
