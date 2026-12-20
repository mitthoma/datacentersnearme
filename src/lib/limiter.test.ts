import { describe, expect, test } from 'vitest';
import { createLimiter } from './limiter.ts';

function clock(start = 0) {
  let t = start;
  return { now: () => t, tick: (ms: number) => (t += ms) };
}

describe('createLimiter', () => {
  test('allows up to the limit inside the window, then refuses', () => {
    const c = clock();
    const limiter = createLimiter({ limit: 3, windowMs: 1000, maxKeys: 10, now: c.now });
    expect([1, 2, 3, 4].map(() => limiter.take('a'))).toEqual([true, true, true, false]);
  });

  test('each key has its own count', () => {
    const limiter = createLimiter({ limit: 1, windowMs: 1000, maxKeys: 10, now: clock().now });
    expect(limiter.take('a')).toBe(true);
    expect(limiter.take('b')).toBe(true);
    expect(limiter.take('a')).toBe(false);
  });

  test('a request falls out of the window once windowMs has passed, not before', () => {
    const c = clock();
    const limiter = createLimiter({ limit: 2, windowMs: 1000, maxKeys: 10, now: c.now });
    limiter.take('a');
    c.tick(500);
    limiter.take('a');
    c.tick(499);
    expect(limiter.take('a')).toBe(false);
    c.tick(1);
    expect(limiter.take('a'), 'the first request is exactly windowMs old').toBe(true);
    expect(limiter.take('a')).toBe(false);
  });

  test('a refused request does not count against the key', () => {
    const c = clock();
    const limiter = createLimiter({ limit: 1, windowMs: 1000, maxKeys: 10, now: c.now });
    limiter.take('a');
    c.tick(900);
    expect(limiter.take('a')).toBe(false);
    c.tick(100);
    expect(limiter.take('a')).toBe(true);
  });

  test('past maxKeys, the key that has waited longest is forgotten', () => {
    const c = clock();
    const limiter = createLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2, now: c.now });
    limiter.take('a');
    limiter.take('b');
    expect(limiter.take('a')).toBe(false); // a is now the newest
    limiter.take('c'); // forgets b, the oldest
    expect(limiter.take('b')).toBe(true);
    expect(limiter.take('a'), 'a was forgotten when b came back').toBe(true);
  });

  test('maxKeys of zero remembers nothing, so nothing is ever refused', () => {
    const limiter = createLimiter({ limit: 1, windowMs: 60_000, maxKeys: 0, now: clock().now });
    expect([1, 2, 3].map(() => limiter.take('a'))).toEqual([true, true, true]);
  });

  test('uses the real clock when none is given', () => {
    const limiter = createLimiter({ limit: 1, windowMs: 60_000, maxKeys: 5 });
    expect(limiter.take('a')).toBe(true);
    expect(limiter.take('a')).toBe(false);
  });
});
