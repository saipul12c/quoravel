/**
 * @quoravel/cache
 *
 * Cache abstraction with TTL and the `remember()` pattern. Ships an
 * in-memory store; Redis or database stores are userland adapters that
 * implement `CacheStore`.
 */

export interface CacheStore {
  get<T = unknown>(key: string): T | undefined;
  set<T>(key: string, value: T, ttlSeconds?: number): void;
  has(key: string): boolean;
  delete(key: string): boolean;
  clear(): void;
}

export interface CacheEntry<T> {
  value: T;
  /** Epoch milliseconds, or `null` for no expiry. */
  expiresAt: number | null;
}

function validateTtl(ttlSeconds: number, label = 'ttlSeconds'): void {
  if (!Number.isFinite(ttlSeconds) || ttlSeconds < 0) {
    throw new RangeError(`${label} harus berupa angka finite non-negatif.`);
  }
}

export class MemoryStore implements CacheStore {
  private readonly entries = new Map<string, CacheEntry<unknown>>();
  private readonly clock: () => number;

  constructor(clock: () => number = Date.now) {
    if (typeof clock !== 'function') throw new TypeError('Clock cache harus berupa fungsi.');
    this.clock = clock;
  }

  get<T = unknown>(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;

    if (entry.expiresAt !== null && entry.expiresAt <= this.clock()) {
      this.entries.delete(key);
      return undefined;
    }

    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlSeconds?: number): void {
    if (typeof key !== 'string' || !key) throw new TypeError('Key cache wajib berupa string non-kosong.');
    if (ttlSeconds !== undefined) validateTtl(ttlSeconds);
    this.entries.set(key, {
      value,
      expiresAt: ttlSeconds === undefined ? null : this.clock() + ttlSeconds * 1000,
    });
  }

  has(key: string): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    if (entry.expiresAt !== null && entry.expiresAt <= this.clock()) {
      this.entries.delete(key);
      return false;
    }
    return true;
  }

  delete(key: string): boolean {
    return this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}

export interface CacheManagerOptions {
  /** Prefix applied to every key. */
  prefix?: string;
  /** Default TTL in seconds. */
  ttlSeconds?: number;
}

export class CacheManager {
  private readonly store: CacheStore;
  private readonly prefix: string;
  private readonly defaultTtl: number | undefined;
  private readonly ownedKeys = new Set<string>();
  private readonly pending = new Map<string, Promise<unknown>>();

  constructor(store: CacheStore = new MemoryStore(), options: CacheManagerOptions = {}) {
    this.store = store;
    this.prefix = options.prefix ?? '';
    this.defaultTtl = options.ttlSeconds;
    if (this.defaultTtl !== undefined) validateTtl(this.defaultTtl, 'ttlSeconds default');
    if (typeof this.prefix !== 'string') throw new TypeError('Prefix cache harus berupa string.');
  }

  private key(key: string): string {
    return this.prefix ? `${this.prefix}:${key}` : key;
  }

  private storeValue<T>(scopedKey: string, value: T, ttlSeconds?: number): void {
    this.store.set(scopedKey, value, ttlSeconds ?? this.defaultTtl);
    this.ownedKeys.add(scopedKey);
  }

  get<T = unknown>(key: string): T | undefined {
    const scopedKey = this.key(key);
    const value = this.store.get<T>(scopedKey);
    if (value === undefined && !this.store.has(scopedKey)) this.ownedKeys.delete(scopedKey);
    return value;
  }

  set<T>(key: string, value: T, ttlSeconds?: number): void {
    if (typeof key !== 'string' || !key) throw new TypeError('Key cache wajib berupa string non-kosong.');
    if (ttlSeconds !== undefined) validateTtl(ttlSeconds);
    const scopedKey = this.key(key);
    // An explicit write supersedes any older asynchronous remember() fill.
    this.pending.delete(scopedKey);
    this.storeValue(scopedKey, value, ttlSeconds);
  }

  has(key: string): boolean {
    const scopedKey = this.key(key);
    const exists = this.store.has(scopedKey);
    if (!exists) this.ownedKeys.delete(scopedKey);
    return exists;
  }

  delete(key: string): boolean {
    const scopedKey = this.key(key);
    this.pending.delete(scopedKey);
    this.ownedKeys.delete(scopedKey);
    return this.store.delete(scopedKey);
  }

  clear(): void {
    for (const key of this.ownedKeys) this.store.delete(key);
    this.ownedKeys.clear();
    this.pending.clear();
  }

  /** Returns the cached value or computes and stores it. */
  async remember<T>(
    key: string,
    ttlSeconds: number | undefined,
    factory: () => T | Promise<T>,
  ): Promise<T> {
    if (this.has(key)) return this.get<T>(key) as T;

    const scopedKey = this.key(key);
    const existing = this.pending.get(scopedKey);
    if (existing) return existing as Promise<T>;

    const pending = Promise.resolve()
      .then(factory)
      .then((value) => {
        // Only the still-current fill may write; set/delete/clear/refresh
        // invalidate older work so stale results cannot overwrite newer data.
        if (this.pending.get(scopedKey) === pending) this.storeValue(scopedKey, value, ttlSeconds);
        return value;
      })
      .finally(() => {
        if (this.pending.get(scopedKey) === pending) this.pending.delete(scopedKey);
      });

    this.pending.set(scopedKey, pending);
    return pending;
  }

  /** Like `remember`, but always recomputes and overwrites. */
  async refresh<T>(
    key: string,
    ttlSeconds: number | undefined,
    factory: () => T | Promise<T>,
  ): Promise<T> {
    if (typeof key !== 'string' || !key) throw new TypeError('Key cache wajib berupa string non-kosong.');
    if (ttlSeconds !== undefined) validateTtl(ttlSeconds);
    const scopedKey = this.key(key);

    // Publish the refresh as the current fill immediately. Concurrent
    // remember() calls share it, and older fills cannot expose stale values.
    const pending = Promise.resolve()
      .then(factory)
      .then((value) => {
        if (this.pending.get(scopedKey) === pending) this.storeValue(scopedKey, value, ttlSeconds);
        return value;
      })
      .finally(() => {
        if (this.pending.get(scopedKey) === pending) this.pending.delete(scopedKey);
      });

    this.pending.set(scopedKey, pending);
    return pending;
  }

  /** Removes a key after the callback settles (success or failure). */
  async forgetAfter<T>(key: string, callback: () => T | Promise<T>): Promise<T> {
    try {
      return await callback();
    } finally {
      this.delete(key);
    }
  }
}

export function createCache(store?: CacheStore, options?: CacheManagerOptions): CacheManager {
  return new CacheManager(store, options);
}
