/**
 * Rate limiter enforcing a minimum delay between requests.
 *
 * Concurrent `acquire()` calls are serialized in call order: each caller is
 * assigned the next free slot synchronously before awaiting, which makes the
 * scheduling race-free on the JS event loop.
 */

export class RateLimiter {
  private nextFreeAt = 0;

  constructor(private readonly minDelayMs: number) {}

  /** Waits until the caller's slot arrives. Resolves immediately when disabled. */
  async acquire(): Promise<void> {
    if (this.minDelayMs <= 0) return;

    const now = Date.now();
    const waitMs = Math.max(0, this.nextFreeAt - now);
    // Reserve the next slot for this caller synchronously (race-free).
    this.nextFreeAt = Math.max(now, this.nextFreeAt) + this.minDelayMs;

    if (waitMs > 0) {
      await sleep(waitMs);
    }
  }
}

/** Portable sleep helper (Bun + Node). */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
