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

  it('coalesces concurrent remember calls for the same key', async () => {
    const cache = new CacheManager();
    let calls = 0;
    let resolveFactory!: (value: string) => void;
    const factory = () => {
      calls++;
      return new Promise<string>((resolve) => { resolveFactory = resolve; });
    };

    const first = cache.remember('shared', 60, factory);
    const second = cache.remember('shared', 60, factory);
    await Promise.resolve();
    expect(calls).toBe(1);

    resolveFactory('one result');
    await expect(Promise.all([first, second])).resolves.toEqual(['one result', 'one result']);
    expect(cache.get('shared')).toBe('one result');
  });

  it('retries a remember factory after rejection and keeps keys independent', async () => {
    const cache = new CacheManager();
    let calls = 0;
    await expect(cache.remember('retry', 60, () => {
      calls++;
      throw new Error('temporary failure');
    })).rejects.toThrow('temporary failure');

    await expect(cache.remember('retry', 60, () => {
      calls++;
      return 'recovered';
    })).resolves.toBe('recovered');
    expect(calls).toBe(2);

    const [left, right] = await Promise.all([
      cache.remember('left', 60, async () => 'L'),
      cache.remember('right', 60, async () => 'R'),
    ]);
    expect([left, right]).toEqual(['L', 'R']);
  });

  it('does not repopulate a key deleted while its factory is pending', async () => {
    const cache = new CacheManager();
    let resolveFactory!: (value: string) => void;
    const pending = cache.remember('cancelled', 60, () =>
      new Promise<string>((resolve) => { resolveFactory = resolve; }),
    );
    await Promise.resolve();
    cache.delete('cancelled');
    resolveFactory('stale');
    await expect(pending).resolves.toBe('stale');
    expect(cache.has('cancelled')).toBe(false);
  });

  it('does not let an older remember fill overwrite an explicit set', async () => {
    const cache = new CacheManager();
    let resolveFactory!: (value: string) => void;
    const pending = cache.remember('versioned', 60, () =>
      new Promise<string>((resolve) => { resolveFactory = resolve; }),
    );
    await Promise.resolve();

    cache.set('versioned', 'explicit');
    resolveFactory('stale');
    await expect(pending).resolves.toBe('stale');
    expect(cache.get('versioned')).toBe('explicit');
  });

  it('does not expose stale values while refresh is pending and coalesces readers', async () => {
    const cache = new CacheManager();
    let resolveOld!: (value: string) => void;
    let resolveFresh!: (value: string) => void;
    const oldFill = cache.remember('refreshed', 60, () =>
      new Promise<string>((resolve) => { resolveOld = resolve; }),
    );
    await Promise.resolve();

    const refresh = cache.refresh('refreshed', 60, () =>
      new Promise<string>((resolve) => { resolveFresh = resolve; }),
    );
    const concurrentRemember = cache.remember('refreshed', 60, () => 'unexpected');
    await Promise.resolve();

    resolveOld('stale');
    await oldFill;
    expect(cache.has('refreshed')).toBe(false);

    resolveFresh('fresh');
    await expect(Promise.all([refresh, concurrentRemember])).resolves.toEqual(['fresh', 'fresh']);
    expect(cache.get('refreshed')).toBe('fresh');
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
