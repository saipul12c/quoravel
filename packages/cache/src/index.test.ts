import { describe, expect, it } from 'vitest';
import { CacheManager, MemoryStore } from './index.js';

describe('CacheManager', () => {
  it('clears only its own prefixed keys when stores are shared', () => {
    const store = new MemoryStore();
    const first = new CacheManager(store, { prefix: 'first' });
    const second = new CacheManager(store, { prefix: 'second' });

    first.set('item', 'one');
    second.set('item', 'two');
    first.clear();

    expect(first.get('item')).toBeUndefined();
    expect(second.get('item')).toBe('two');
  });

  it('distinguishes a cached undefined value from a missing key', async () => {
    const cache = new CacheManager();
    await cache.remember('optional', 60, () => undefined);
    expect(cache.has('optional')).toBe(true);
    let called = false;
    await cache.remember('optional', 60, () => { called = true; return 'fallback'; });
    expect(called).toBe(false);
  });
});


describe('Cache TTL validation', () => {
  it('rejects negative and non-finite TTL values', () => {
    const store = new MemoryStore();
    expect(() => store.set('bad', 'value', -1)).toThrow('ttlSeconds');
    expect(() => store.set('bad', 'value', Number.NaN)).toThrow('ttlSeconds');
    expect(() => new CacheManager(store, { ttlSeconds: Number.POSITIVE_INFINITY }))
      .toThrow('ttlSeconds default');
    expect(() => new CacheManager(store).set('bad', 'value', -0.5)).toThrow('ttlSeconds');
  });

  it('expires entries exactly at the TTL boundary', () => {
    let now = 1000;
    const store = new MemoryStore(() => now);
    store.set('short', 'value', 1);
    expect(store.get('short')).toBe('value');
    now = 2000;
    expect(store.has('short')).toBe(false);
    expect(store.get('short')).toBeUndefined();
  });

  it('rejects empty cache keys', () => {
    const store = new MemoryStore();
    expect(() => store.set('', 'value')).toThrow('Key cache');
    expect(() => new CacheManager(store).set('', 'value')).toThrow('Key cache');
  });
});
