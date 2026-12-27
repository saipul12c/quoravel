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
  /** Minimum cosine similarity for a hit. Default `0.9`. */
  threshold?: number;
  /** Time-to-live in milliseconds. Default: no expiry. */
  ttlMs?: number;
  /** Maximum stored entries. Default `500`. */
  maxEntries?: number;
  /** Similarity function, cosine by default. */
  similarity?: (a: readonly number[], b: readonly number[]) => number;
  /** Called whenever an entry is evicted (capacity or TTL). */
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

export class SemanticCache<T> {
  private readonly entries: CacheEntry<T>[] = [];
  private readonly options: ResolvedOptions<T>;
  private readonly ttlMs: number | undefined;
  private readonly onEvict: ((value: T) => void) | undefined;
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(options: SemanticCacheOptions<T>) {
    const threshold = options.threshold ?? 0.9;
    if (threshold < 0 || threshold > 1) throw new Error('Threshold harus di antara 0 dan 1.');
    this.options = {
      embed: options.embed,
      threshold,
      maxEntries: options.maxEntries ?? 500,
      similarity: options.similarity ?? cosineSimilarity,
    };
    this.ttlMs = options.ttlMs;
    this.onEvict = options.onEvict;
  }

  /** Returns the closest unexpired entry at or above the threshold. */
  async get(query: string): Promise<CacheHit<T> | undefined> {
    this.prune();
    const vector = await this.options.embed(query);
    let best: CacheEntry<T> | undefined;
    let bestScore = -1;
    for (const entry of this.entries) {
      const score = this.options.similarity(vector, entry.vector);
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
    this.prune();
    const vector = await this.options.embed(query);
    this.entries.push({ query, vector, value, createdAt: Date.now() });
    while (this.entries.length > this.options.maxEntries) {
      const [evicted] = this.entries.splice(0, 1);
      if (evicted) this.evict(evicted);
    }
  }

  clear(): void {
    this.entries.length = 0;
  }

  stats(): CacheStats {
    return { hits: this.hits, misses: this.misses, size: this.entries.length, evictions: this.evictions };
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
  }

  private evict(entry: CacheEntry<T>): void {
    this.evictions += 1;
    this.onEvict?.(entry.value);
  }
}

function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < length; index += 1) {
    const left = a[index] ?? 0;
    const right = b[index] ?? 0;
    dot += left * right;
    normA += left * left;
    normB += right * right;
  }
  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  return denominator === 0 ? 0 : dot / denominator;
}

export function createSemanticCache<T>(options: SemanticCacheOptions<T>): SemanticCache<T> {
  return new SemanticCache(options);
}
