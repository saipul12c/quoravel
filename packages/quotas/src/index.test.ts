import { describe, expect, it } from 'vitest';
import { QuotaExceededError, QuotaManager } from './index.js';

describe('QuotaManager', () => {
  it('consumes, releases, and resets usage within a window', () => {
    let now = 1_000;
    const quotas = new QuotaManager(() => now).define({ resource: 'api', limit: 3, windowMs: 5_000 });
    expect(quotas.consume('api', 2).remaining).toBe(1);
    expect(quotas.canConsume('api')).toBe(true);
    expect(() => quotas.consume('api', 2)).toThrow(QuotaExceededError);
    expect(quotas.release('api', 1).used).toBe(1);
    now += 5_000;
    expect(quotas.usageOf('api').used).toBe(0);
    quotas.consume('api');
    quotas.reset('api');
    expect(quotas.usageOf('api').used).toBe(0);
  });

  it('rejects invalid limits and consumption/release amounts', () => {
    const quotas = new QuotaManager();
    expect(() => quotas.define({ resource: 'bad', limit: Number.NaN })).toThrow();
    expect(() => quotas.define({ resource: 'bad', limit: 1, windowMs: Number.POSITIVE_INFINITY })).toThrow();
    expect(() => quotas.define({ resource: '', limit: 1 })).toThrow();
    quotas.define({ resource: 'api', limit: 10 });
    for (const amount of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => quotas.consume('api', amount)).toThrow();
      expect(() => quotas.release('api', amount)).toThrow();
      expect(() => quotas.canConsume('api', amount)).toThrow();
    }
    expect(quotas.usageOf('api').used).toBe(0);
  });

  it('allows an explicitly unlimited quota', () => {
    const quotas = new QuotaManager().define({ resource: 'unlimited', limit: Number.POSITIVE_INFINITY });
    expect(quotas.consume('unlimited', 1_000_000).remaining).toBe(Number.POSITIVE_INFINITY);
  });
});
