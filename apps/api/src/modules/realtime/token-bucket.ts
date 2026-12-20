/**
 * Token bucket: `capacity` tokens at most, refilled at `refillPerSecond`.
 * The clock is a parameter so that tests do not depend on time.
 */
export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
    now: number,
  ) {
    this.tokens = capacity;
    this.last = now;
  }

  /** Takes one token. False when the bucket is empty. */
  take(now: number): boolean {
    const elapsedSeconds = Math.max(now - this.last, 0) / 1000;
    this.tokens = Math.min(
      this.capacity,
      this.tokens + elapsedSeconds * this.refillPerSecond,
    );
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
