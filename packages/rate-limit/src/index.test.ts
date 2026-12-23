import { describe, expect, it } from 'vitest';
import { TokenBucketLimiter, rateLimitHeaders } from './index.js';

describe('TokenBucketLimiter', () => {
  it('consumes tokens and rejects requests when the bucket is empty', () => {
    const limiter = new TokenBucketLimiter({ limit: 2, window: 1000, now: () => 0 });
    expect(limiter.consume('user').allowed).toBe(true);
    expect(limiter.consume('user').allowed).toBe(true);
    const rejected = limiter.consume('user');
    expect(rejected.allowed).toBe(false);
    expect(rejected.remaining).toBe(0);
    expect(rejected.retryAfter).toBe(500);
  });
  it('rejects costs greater than capacity and invalid costs', () => {
    const limiter = new TokenBucketLimiter({ limit: 5, window: 1000 });
    expect(() => limiter.consume('user', 6)).toThrow(RangeError);
    expect(() => limiter.consume('user', Number.POSITIVE_INFINITY)).toThrow(/finite/);
    expect(() => limiter.consume('user', 0)).toThrow(/finite/);
  });
  it('refills gradually and reports the full-bucket reset time', () => {
    let now = 0;
    const limiter = new TokenBucketLimiter({ limit: 4, refill: 2, window: 1000, now: () => now });
    limiter.consume('user', 4);
    now = 500;
    expect(limiter.peek('user').remaining).toBe(1);
    expect(limiter.peek('user').reset).toBe(2000);
  });
  it('isolates keys and supports reset', () => {
    const limiter = new TokenBucketLimiter({ limit: 1, window: 1000, now: () => 0 });
    limiter.consume('a');
    expect(limiter.peek('a').allowed).toBe(false);
    expect(limiter.peek('b').allowed).toBe(true);
    limiter.reset('a');
    expect(limiter.peek('a').allowed).toBe(true);
    limiter.reset();
    expect(limiter.size).toBe(0);
  });
  it('validates configuration and clock values', () => {
    expect(() => new TokenBucketLimiter({ limit: Number.NaN, window: 1000 })).toThrow(/limit/);
    expect(() => new TokenBucketLimiter({ limit: 1, window: Number.POSITIVE_INFINITY })).toThrow(/window/);
    expect(() => new TokenBucketLimiter({ limit: 1, refill: 0, window: 1000 })).toThrow(/refill/);
    const limiter = new TokenBucketLimiter({ limit: 1, window: 1000, now: () => Number.NaN });
    expect(() => limiter.consume('user')).toThrow(/timestamp finite/);
  });
  it('produces retry-after headers only for rejected requests', () => {
    const limiter = new TokenBucketLimiter({ limit: 1, window: 1000, now: () => 0 });
    const allowed = limiter.consume('user');
    const rejected = limiter.consume('user');
    expect(rateLimitHeaders(allowed)['retry-after']).toBeUndefined();
    expect(rateLimitHeaders(rejected)['retry-after']).toBe('1');
  });
  it('bounds bucket cardinality and reclaims fully replenished buckets', () => {
    let now = 0;
    const limiter = new TokenBucketLimiter({ limit: 2, window: 1000, maxBuckets: 1, now: () => now });
    expect(limiter.consume('client-a').allowed).toBe(true);
    expect(limiter.size).toBe(1);
    const blocked = limiter.consume('client-b');
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(limiter.size).toBe(1);

    now = 1000;
    expect(limiter.consume('client-b').allowed).toBe(true);
    expect(limiter.size).toBe(1);
  });
  it('validates bucket capacity and key values', () => {
    expect(() => new TokenBucketLimiter({ limit: 1, window: 1000, maxBuckets: 0 })).toThrow(/maxBuckets/);
    const limiter = new TokenBucketLimiter({ limit: 1, window: 1000 });
    expect(() => limiter.consume('')).toThrow(/Key rate limiter/);
  });

});
