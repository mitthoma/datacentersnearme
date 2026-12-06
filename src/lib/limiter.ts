// An in-process rate limiter. A courtesy, not the defense: it lives in one
// instance's memory and forgets everything on restart.

export interface Limiter {
  take(key: string): boolean;
}

export function createLimiter(options: {
  limit: number;
  windowMs: number;
  maxKeys: number;
  now?: () => number;
}): Limiter {
  const { limit, windowMs, maxKeys } = options;
  const now = options.now ?? Date.now;

  // Each key holds the times of its allowed requests inside the window.
  // A Map keeps insertion order, and every request re-inserts its key, so the
  // first key is always the one that has gone longest without a request.
  const keys = new Map<string, number[]>();

  return {
    take(key: string): boolean {
      const t = now();
      const times = (keys.get(key) ?? []).filter((at) => t - at < windowMs);

      keys.delete(key);
      while (keys.size >= maxKeys && keys.size > 0) {
        const oldest = keys.keys().next().value as string;
        keys.delete(oldest);
      }

      const allowed = times.length < limit;
      if (allowed) times.push(t);
      if (maxKeys > 0) keys.set(key, times);
      return allowed;
    },
  };
}
