/**
 * @quoravel/embeddings
 *
 * Provider-agnostic embedding generation, bounded batching, cache adapters,
 * cancellation, and vector similarity helpers.
 */
export type EmbeddingVector = readonly number[];

export interface EmbeddingRequestOptions {
  signal?: AbortSignal;
}

export interface EmbeddingProvider {
  readonly id: string;
  readonly dimensions: number;
  /** Optional model/revision identifier, included in cache identity. */
  readonly modelVersion?: string;
  embed(texts: readonly string[], options?: EmbeddingRequestOptions): Promise<readonly EmbeddingVector[]>;
}

export interface EmbeddingCacheAdapter {
  get(key: string): Promise<EmbeddingVector | undefined>;
  set(key: string, vector: EmbeddingVector, ttlMs?: number): Promise<void>;
  delete?(key: string): Promise<void>;
  clear?(): Promise<void>;
}

export interface EmbeddingServiceOptions {
  /** Maximum texts sent to a provider in one request. Defaults to 64. */
  maxBatchSize?: number;
  /** Cache TTL in milliseconds. Defaults to five minutes; 0 disables caching. */
  cacheTtlMs?: number;
  /** Maximum entries for the built-in in-memory cache. Defaults to 500. */
  maxCacheEntries?: number;
  /** Custom cache key function, useful for tenant/model namespaces. */
  cacheKey?: (provider: EmbeddingProvider, text: string) => string;
  /** Optional persistent/distributed cache. Without it, a bounded in-memory cache is used. */
  cache?: EmbeddingCacheAdapter;
}

export interface EmbeddingCandidate {
  text: string;
  vector: EmbeddingVector;
}

export interface EmbeddingMatch {
  text: string;
  score: number;
  index: number;
}

export type EmbeddingErrorCode =
  | 'no-provider'
  | 'dimension-mismatch'
  | 'empty-input'
  | 'invalid-vector'
  | 'provider-response'
  | 'aborted';

export class EmbeddingError extends Error {
  constructor(message: string, readonly code: EmbeddingErrorCode) {
    super(message);
    this.name = 'EmbeddingError';
  }
}

function assertSameDimensions(a: EmbeddingVector, b: EmbeddingVector): void {
  if (a.some((value) => !Number.isFinite(value)) || b.some((value) => !Number.isFinite(value))) {
    throw new EmbeddingError('Vektor harus berisi angka finite.', 'invalid-vector');
  }
  if (a.length !== b.length) {
    throw new EmbeddingError('Dimensi vektor berbeda: ' + a.length + ' vs ' + b.length + '.', 'dimension-mismatch');
  }
}

function validateVector(vector: EmbeddingVector, dimensions: number): void {
  if (!Array.isArray(vector) || vector.length !== dimensions) {
    throw new EmbeddingError('Provider mengembalikan dimensi vektor yang tidak sesuai.', 'dimension-mismatch');
  }
  if (vector.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new EmbeddingError('Vektor embedding harus berisi angka finite.', 'invalid-vector');
  }
}

function copyVector(vector: EmbeddingVector): number[] {
  return Array.from(vector);
}

function defaultCacheKey(provider: EmbeddingProvider, text: string): string {
  // JSON tuple avoids ambiguous concatenation; cache instances should be scoped per tenant.
  return JSON.stringify([provider.id, provider.modelVersion ?? '', text]);
}

export function dotProduct(a: EmbeddingVector, b: EmbeddingVector): number {
  assertSameDimensions(a, b);
  let total = 0;
  for (let index = 0; index < a.length; index += 1) total += (a[index] ?? 0) * (b[index] ?? 0);
  return total;
}

export function magnitude(vector: EmbeddingVector): number {
  return Math.sqrt(dotProduct(vector, vector));
}

export function normalize(vector: EmbeddingVector): number[] {
  const length = magnitude(vector);
  return length === 0 ? vector.map(() => 0) : vector.map((value) => value / length);
}

export function cosineSimilarity(a: EmbeddingVector, b: EmbeddingVector): number {
  assertSameDimensions(a, b);
  const denominator = magnitude(a) * magnitude(b);
  return denominator === 0 ? 0 : dotProduct(a, b) / denominator;
}

/** Mengurutkan kandidat berdasarkan kemiripan kosinus terhadap query. */
export function nearestNeighbours(
  query: EmbeddingVector,
  candidates: readonly EmbeddingCandidate[],
  limit = 5,
): EmbeddingMatch[] {
  if (!Number.isInteger(limit) || limit < 0) throw new RangeError('Limit tetangga harus integer non-negatif.');
  return candidates
    .map((candidate, index) => ({ text: candidate.text, score: cosineSimilarity(query, candidate.vector), index }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

interface CacheEntry {
  vector: number[];
  expiresAt: number;
}

export class EmbeddingService {
  private readonly providers = new Map<string, EmbeddingProvider>();
  private readonly memoryCache = new Map<string, CacheEntry>();
  private readonly maxBatchSize: number;
  private readonly cacheTtlMs: number;
  private readonly maxCacheEntries: number;
  private readonly cache: EmbeddingCacheAdapter | undefined;
  private readonly cacheKey: (provider: EmbeddingProvider, text: string) => string;

  constructor(options: EmbeddingServiceOptions = {}) {
    this.maxBatchSize = options.maxBatchSize ?? 64;
    this.cacheTtlMs = options.cacheTtlMs ?? 5 * 60_000;
    this.maxCacheEntries = options.maxCacheEntries ?? 500;
    if (!Number.isInteger(this.maxBatchSize) || this.maxBatchSize < 1) {
      throw new RangeError('maxBatchSize harus integer positif.');
    }
    if (!Number.isFinite(this.cacheTtlMs) || this.cacheTtlMs < 0) {
      throw new RangeError('cacheTtlMs harus berupa angka finite non-negatif.');
    }
    if (!Number.isInteger(this.maxCacheEntries) || this.maxCacheEntries < 0) {
      throw new RangeError('maxCacheEntries harus integer non-negatif.');
    }
    this.cache = options.cache;
    this.cacheKey = options.cacheKey ?? defaultCacheKey;
  }

  register(provider: EmbeddingProvider): this {
    if (!provider || typeof provider.id !== 'string' || !provider.id.trim() ||
      !Number.isInteger(provider.dimensions) || provider.dimensions <= 0 ||
      typeof provider.embed !== 'function') {
      throw new EmbeddingError('Definisi provider embedding tidak valid.', 'dimension-mismatch');
    }
    this.providers.set(provider.id, provider);
    return this;
  }

  unregister(id: string): boolean {
    const removed = this.providers.delete(id);
    for (const key of this.memoryCache.keys()) {
      try {
        const identity: unknown = JSON.parse(key);
        if (Array.isArray(identity) && identity[0] === id) this.memoryCache.delete(key);
      } catch {
        // Custom cache keys are opaque; they are evicted by TTL/LRU.
      }
    }
    return removed;
  }

  has(id: string): boolean { return this.providers.has(id); }
  get(id: string): EmbeddingProvider | undefined { return this.providers.get(id); }
  list(): EmbeddingProvider[] { return [...this.providers.values()]; }

  async embed(
    texts: readonly string[],
    providerId?: string,
    options: EmbeddingRequestOptions = {},
  ): Promise<readonly EmbeddingVector[]> {
    if (texts.length === 0) return [];
    const provider = providerId === undefined ? this.firstProvider() : this.requireProvider(providerId);
    if (options.signal?.aborted) throw new EmbeddingError('Pembuatan embedding dibatalkan.', 'aborted');

    const output = new Array<EmbeddingVector>(texts.length);
    const pending = new Map<string, { text: string; indexes: number[] }>();
    const keys = texts.map((text) => this.cacheKey(provider, text));

    for (let index = 0; index < texts.length; index += 1) {
      const text = texts[index]!;
      const key = keys[index]!;
      const cached = await this.readCache(key);
      if (cached) {
        try {
          validateVector(cached, provider.dimensions);
          output[index] = cached;
          continue;
        } catch {
          await this.cache?.delete?.(key);
        }
      }
      {
        const existing = pending.get(key);
        if (existing) existing.indexes.push(index);
        else pending.set(key, { text, indexes: [index] });
      }
    }

    const requests = [...pending.entries()];
    for (let offset = 0; offset < requests.length; offset += this.maxBatchSize) {
      if (options.signal?.aborted) throw new EmbeddingError('Pembuatan embedding dibatalkan.', 'aborted');
      const batch = requests.slice(offset, offset + this.maxBatchSize);
      const vectors = await provider.embed(batch.map(([, item]) => item.text), options);
      if (!Array.isArray(vectors) || vectors.length !== batch.length) {
        throw new EmbeddingError('Provider mengembalikan jumlah vektor yang tidak sesuai.', 'provider-response');
      }
      for (let index = 0; index < batch.length; index += 1) {
        const [key, item] = batch[index]!;
        const vector = vectors[index]!;
        validateVector(vector, provider.dimensions);
        const copy = copyVector(vector);
        for (const targetIndex of item.indexes) output[targetIndex] = copyVector(copy);
        await this.writeCache(key, copy);
      }
    }
    return output.map((vector) => copyVector(vector));
  }

  async clearCache(): Promise<void> {
    this.memoryCache.clear();
    await this.cache?.clear?.();
  }

  private async readCache(key: string): Promise<number[] | undefined> {
    if (this.cacheTtlMs === 0) return undefined;
    if (this.cache) {
      const value = await this.cache.get(key);
      return value ? copyVector(value) : undefined;
    }
    const entry = this.memoryCache.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.memoryCache.delete(key);
      return undefined;
    }
    // Refresh insertion order for a small LRU cache.
    this.memoryCache.delete(key);
    this.memoryCache.set(key, entry);
    return copyVector(entry.vector);
  }

  private async writeCache(key: string, vector: EmbeddingVector): Promise<void> {
    if (this.cacheTtlMs === 0) return;
    if (this.cache) {
      await this.cache.set(key, copyVector(vector), this.cacheTtlMs);
      return;
    }
    if (this.maxCacheEntries === 0) return;
    this.memoryCache.delete(key);
    this.memoryCache.set(key, { vector: copyVector(vector), expiresAt: Date.now() + this.cacheTtlMs });
    while (this.memoryCache.size > this.maxCacheEntries) {
      const oldest = this.memoryCache.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.memoryCache.delete(oldest);
    }
  }

  private firstProvider(): EmbeddingProvider {
    for (const provider of this.providers.values()) return provider;
    throw new EmbeddingError('Belum ada provider embedding yang terdaftar.', 'no-provider');
  }

  private requireProvider(id: string): EmbeddingProvider {
    const provider = this.providers.get(id);
    if (!provider) throw new EmbeddingError('Provider embedding "' + id + '" tidak terdaftar.', 'no-provider');
    return provider;
  }
}

export function createEmbeddingService(
  providers: readonly EmbeddingProvider[] = [],
  options: EmbeddingServiceOptions = {},
): EmbeddingService {
  const service = new EmbeddingService(options);
  for (const provider of providers) service.register(provider);
  return service;
}
