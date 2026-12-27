/**
 * @quoravel/semantic-cache
 *
 * Caches values by meaning instead of exact key: a query embedding is
 * compared against stored entries with cosine similarity, and the closest
 * entry above the threshold is returned.
 */

export type Embedder = (text: string) => readonly number[] | Promise<readonly number[]>;

export interface SemanticCacheOptions<T> {
  embed: Embedder;
  /** Minimum similarity score. Default `0.9`. */
  threshold?: number;
  /** Time-to-live in milliseconds. Default: no expiry; zero expires immediately. */
  ttlMs?: number;
  /** Maximum stored entries. Default `500`. Must be a positive integer. */
  maxEntries?: number;
  /** Similarity function, cosine by default. Must return a finite score in [0, 1]. */
  similarity?: (a: readonly number[], b: readonly number[]) => number;
  /** Called whenever an entry is evicted (capacity or TTL). Observer errors are ignored. */
  onEvict?: (value: T) => void;
}

export interface CacheStats {
  hits: number;
  misses: number;
  size: number;
  evictions: number;
}

export interface CacheHit<T> {
  value: T;
  score: number;
}

interface CacheEntry<T> {
  query: string;
  vector: readonly number[];
  value: T;
  createdAt: number;
}

type ResolvedOptions<T> = Required<Pick<SemanticCacheOptions<T>, 'embed' | 'threshold' | 'maxEntries' | 'similarity'>>;

function validateVector(value: readonly number[], label: string): number[] {
  if (!Array.isArray(value) || value.length === 0 ||
      value.some((item) => typeof item !== 'number' || !Number.isFinite(item))) {
    throw new TypeError(`${label} harus berupa array angka finite dan tidak kosong.`);
  }
  return [...value];
}

export class SemanticCache<T> {
  private readonly entries: CacheEntry<T>[] = [];
  private readonly options: ResolvedOptions<T>;
  private readonly ttlMs: number | undefined;
  private readonly onEvict: ((value: T) => void) | undefined;
  private dimension: number | undefined;
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(options: SemanticCacheOptions<T>) {
    if (!options || typeof options.embed !== 'function') {
      throw new TypeError('Fungsi embed wajib tersedia.');
    }
    const threshold = options.threshold ?? 0.9;
    const maxEntries = options.maxEntries ?? 500;
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
      throw new RangeError('Threshold harus berupa angka finite di antara 0 dan 1.');
    }
    if (!Number.isSafeInteger(maxEntries) || maxEntries < 1) {
      throw new RangeError('maxEntries harus berupa bilangan bulat positif.');
    }
    if (options.ttlMs !== undefined && (!Number.isFinite(options.ttlMs) || options.ttlMs < 0)) {
      throw new RangeError('ttlMs harus berupa angka finite non-negatif.');
    }
    if (options.similarity !== undefined && typeof options.similarity !== 'function') {
      throw new TypeError('similarity harus berupa fungsi.');
    }
    if (options.onEvict !== undefined && typeof options.onEvict !== 'function') {
      throw new TypeError('onEvict harus berupa fungsi.');
    }
    this.options = {
      embed: options.embed,
      threshold,
      maxEntries,
      similarity: options.similarity ?? cosineSimilarity,
    };
    this.ttlMs = options.ttlMs;
    this.onEvict = options.onEvict;
  }

  /** Returns the closest unexpired entry at or above the threshold. */
  async get(query: string): Promise<CacheHit<T> | undefined> {
    this.validateQuery(query);
    this.prune();
    const vector = await this.embed(query);
    let best: CacheEntry<T> | undefined;
    let bestScore = -1;
    for (const entry of this.entries) {
      const score = this.options.similarity(vector, entry.vector);
      if (!Number.isFinite(score) || score < 0 || score > 1) {
        throw new RangeError('Fungsi similarity harus menghasilkan skor finite di antara 0 dan 1.');
      }
      if (score > bestScore) {
        bestScore = score;
        best = entry;
      }
    }
    if (best && bestScore >= this.options.threshold) {
      this.hits += 1;
      return { value: best.value, score: bestScore };
    }
    this.misses += 1;
    return undefined;
  }

  async set(query: string, value: T): Promise<void> {
    this.validateQuery(query);
    this.prune();
    const vector = await this.embed(query);
    if (this.dimension !== undefined && vector.length !== this.dimension) {
      throw new RangeError(`Dimensi embedding tidak konsisten: diharapkan ${this.dimension}, diterima ${vector.length}.`);
    }
    this.dimension ??= vector.length;
    this.entries.push({ query, vector, value, createdAt: Date.now() });
    while (this.entries.length > this.options.maxEntries) {
      const [evicted] = this.entries.splice(0, 1);
      if (evicted) this.evict(evicted);
    }
  }

  clear(): void {
    this.entries.length = 0;
    this.dimension = undefined;
  }

  stats(): CacheStats {
    return { hits: this.hits, misses: this.misses, size: this.entries.length, evictions: this.evictions };
  }

  private validateQuery(query: string): void {
    if (typeof query !== 'string') throw new TypeError('Query harus berupa string.');
  }

  private async embed(query: string): Promise<number[]> {
    const vector = validateVector(await this.options.embed(query), 'Embedding');
    if (this.dimension !== undefined && vector.length !== this.dimension) {
      throw new RangeError(`Dimensi embedding tidak konsisten: diharapkan ${this.dimension}, diterima ${vector.length}.`);
    }
    return vector;
  }

  private prune(): void {
    const ttlMs = this.ttlMs;
    if (ttlMs === undefined) return;
    const now = Date.now();
    for (let index = this.entries.length - 1; index >= 0; index -= 1) {
      const entry = this.entries[index];
      if (entry && now - entry.createdAt >= ttlMs) {
        this.entries.splice(index, 1);
        this.evict(entry);
      }
    }
    if (this.entries.length === 0) this.dimension = undefined;
  }

  private evict(entry: CacheEntry<T>): void {
    this.evictions += 1;
    try {
      this.onEvict?.(entry.value);
    } catch {
      // Eviction observers must not break cache operations.
    }
  }
}

function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) throw new RangeError('Dimensi embedding harus sama.');
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index] ?? 0;
    const right = b[index] ?? 0;
    dot += left * right;
    normA += left * left;
    normB += right * right;
  }
  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) return 0;
  // Normalize numerical drift so the default score always remains in [0, 1].
  return Math.max(0, Math.min(1, dot / denominator));
}

export function createSemanticCache<T>(options: SemanticCacheOptions<T>): SemanticCache<T> {
  return new SemanticCache(options);
}
