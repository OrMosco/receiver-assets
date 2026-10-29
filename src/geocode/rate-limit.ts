export type Clock = () => number;
export type Sleeper = (ms: number) => Promise<void>;

const defaultSleep: Sleeper = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Serializes work and waits `minIntervalMs` after each call before the next one starts.
 * A thrown call still reserves the interval, so a failing request does not burst the next one.
 */
export function createRateLimiter(
  minIntervalMs: number,
  now: Clock = Date.now,
  sleep: Sleeper = defaultSleep,
): <T>(run: () => Promise<T>) => Promise<T> {
  const interval = Number.isFinite(minIntervalMs) && minIntervalMs > 0 ? minIntervalMs : 0;
  let nextAt = 0;
  let tail: Promise<unknown> = Promise.resolve();

  return function limit<T>(run: () => Promise<T>): Promise<T> {
    const turn = tail.then(async () => {
      const wait = Math.max(0, nextAt - now());
      if (wait > 0) await sleep(wait);
      try {
        return await run();
      } finally {
        nextAt = now() + interval;
      }
    });
    tail = turn.then(
      () => undefined,
      () => undefined,
    );
    return turn;
  };
}

export function rateLimitIntervalMs(raw: string | undefined): number {
  if (raw == null || raw.trim() === '') return 250;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return 250;
  return value;
}
