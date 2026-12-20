import { TokenBucket } from './token-bucket.js';

export type LimitedCommand = 'paint' | 'undo' | 'cursor' | 'join';

/** Capacity (burst) and refill per second of each command. */
export const SOCKET_LIMITS: Record<
  LimitedCommand,
  { capacity: number; perSecond: number }
> = {
  paint: { capacity: 60, perSecond: 30 },
  undo: { capacity: 10, perSecond: 5 },
  cursor: { capacity: 15, perSecond: 15 },
  // 5 per minute and per socket.
  join: { capacity: 5, perSecond: 5 / 60 },
};

/** More than this many refusals within the window: the connection is cut. */
export const ABUSE_LIMIT = 20;
export const ABUSE_WINDOW_MS = 10_000;

/** The in-memory limits of one connection. */
export class ConnectionLimits {
  private readonly buckets: Record<LimitedCommand, TokenBucket>;
  private overflows: number[] = [];

  constructor(now: number) {
    this.buckets = {
      paint: this.bucket('paint', now),
      undo: this.bucket('undo', now),
      cursor: this.bucket('cursor', now),
      join: this.bucket('join', now),
    };
  }

  allow(command: LimitedCommand, now: number): boolean {
    return this.buckets[command].take(now);
  }

  /** Records a refusal. True when the connection abuses (the caller cuts it). */
  recordOverflow(now: number): boolean {
    this.overflows = this.overflows.filter(
      (instant) => now - instant < ABUSE_WINDOW_MS,
    );
    this.overflows.push(now);
    return this.overflows.length > ABUSE_LIMIT;
  }

  private bucket(command: LimitedCommand, now: number): TokenBucket {
    const { capacity, perSecond } = SOCKET_LIMITS[command];
    return new TokenBucket(capacity, perSecond, now);
  }
}
