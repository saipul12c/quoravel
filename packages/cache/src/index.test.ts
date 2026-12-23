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
