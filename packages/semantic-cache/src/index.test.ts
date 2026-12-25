import { describe, expect, it, vi } from 'vitest';
import { SemanticCache } from './index.js';

describe('SemanticCache', () => {
  it('returns nearest semantic hit and tracks hit/miss counters', async () => {
    const cache = new SemanticCache<string>({
      embed: async (text) => text === 'same' ? [1, 0] : [0, 1],
      threshold: 0.9,
    });
    await cache.set('same', 'cached');
    await expect(cache.get('same')).resolves.toMatchObject({ value: 'cached', score: 1 });
    await expect(cache.get('other')).resolves.toBeUndefined();
    expect(cache.stats()).toMatchObject({ hits: 1, misses: 1, size: 1 });
  });

  it('evicts oldest entries at capacity and validates options', async () => {
    const onEvict = vi.fn();
    const cache = new SemanticCache<number>({ embed: async () => [1], maxEntries: 1, onEvict });
    await cache.set('a', 1);
    await cache.set('b', 2);
    expect(cache.stats().evictions).toBe(1);
    expect(onEvict).toHaveBeenCalledWith(1);
    expect(() => new SemanticCache({ embed: async () => [1], threshold: 2 })).toThrow(RangeError);
    expect(() => new SemanticCache({ embed: async () => [1], maxEntries: 0 })).toThrow(RangeError);
    expect(() => new SemanticCache({ embed: async () => [1], maxEntries: 1.5 })).toThrow(RangeError);
    expect(() => new SemanticCache({ embed: async () => [1], ttlMs: -1 })).toThrow(RangeError);
  });

  it('expires entries and reports TTL evictions', async () => {
    vi.useFakeTimers();
    try {
      const onEvict = vi.fn();
      const cache = new SemanticCache<number>({ embed: async () => [1], ttlMs: 100, onEvict });
      await cache.set('a', 1);
      vi.advanceTimersByTime(100);
      await expect(cache.get('a')).resolves.toBeUndefined();
      expect(cache.stats()).toMatchObject({ size: 0, evictions: 1, misses: 1 });
      expect(onEvict).toHaveBeenCalledWith(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects invalid vectors and inconsistent dimensions', async () => {
    const cache = new SemanticCache<number>({
      embed: async (text) => text === 'bad' ? [1, Number.NaN] : text === 'short' ? [1] : [1, 0],
    });
    await cache.set('valid', 1);
    await expect(cache.set('short', 2)).rejects.toThrow(RangeError);
    await expect(cache.get('bad')).rejects.toThrow(TypeError);
    await expect(cache.get(42 as unknown as string)).rejects.toThrow(TypeError);
  });

  it('isolates observer errors and validates custom similarity scores', async () => {
    const cache = new SemanticCache<number>({
      embed: async () => [1],
      maxEntries: 1,
      onEvict: () => { throw new Error('observer failed'); },
    });
    await cache.set('a', 1);
    await expect(cache.set('b', 2)).resolves.toBeUndefined();
    const invalidScore = new SemanticCache<number>({
      embed: async () => [1],
      similarity: () => Number.POSITIVE_INFINITY,
    });
    await invalidScore.set('a', 1);
    await expect(invalidScore.get('b')).rejects.toThrow(RangeError);
  });

  it('clears entries and resets the vector dimension', async () => {
    const cache = new SemanticCache<number>({ embed: async (text) => text === 'wide' ? [1, 0] : [1] });
    await cache.set('narrow', 1);
    cache.clear();
    await expect(cache.set('wide', 2)).resolves.toBeUndefined();
    expect(cache.stats().size).toBe(1);
  });
});
