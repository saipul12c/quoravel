/**
 * @quoravel/rate-limit
 * In-memory, key-based rate limiting with a token-bucket algorithm.
 */
export interface RateLimitOptions { limit: number; refill?: number; window: number; now?: () => number; maxBuckets?: number; }
export interface RateLimitResult {
  allowed: boolean; limit: number; remaining: number;
  /** Epoch ms when the bucket is full again. */ reset: number;
  /** Milliseconds until the next token; 0 when allowed. */ retryAfter: number;
}
interface Bucket { tokens: number; updatedAt: number; }
export class TokenBucketLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly limit: number;
  private readonly refill: number;
  private readonly window: number;
  private readonly now: () => number;
  private readonly maxBuckets: number;
  constructor(options: RateLimitOptions) {
    if (!Number.isFinite(options.limit) || options.limit <= 0) throw new Error('limit harus berupa angka finite lebih besar dari 0.');
    if (!Number.isFinite(options.window) || options.window <= 0) throw new Error('window harus berupa angka finite lebih besar dari 0.');
    this.limit = options.limit;
    this.refill = options.refill ?? options.limit;
    if (!Number.isFinite(this.refill) || this.refill <= 0) throw new Error('refill harus berupa angka finite lebih besar dari 0.');
    this.window = options.window;
    this.now = options.now ?? Date.now;
    this.maxBuckets = options.maxBuckets ?? 10_000;
    if (!Number.isSafeInteger(this.maxBuckets) || this.maxBuckets <= 0) {
      throw new Error('maxBuckets harus berupa bilangan bulat positif.');
    }
  }
  /** Consumes cost tokens when available. */
  consume(key: string, cost = 1): RateLimitResult {
    if (!Number.isFinite(cost) || cost <= 0) throw new Error('cost harus berupa angka finite lebih besar dari 0.');
    if (cost > this.limit) throw new RangeError('cost tidak boleh melebihi kapasitas bucket (limit).');
    const timestamp = this.timestamp();
    const bucket = this.bucket(key, timestamp);
    if (!bucket) {
      return { allowed: false, limit: this.limit, remaining: 0, reset: timestamp + this.window, retryAfter: this.window };
    }
    const allowed = bucket.tokens >= cost;
    if (allowed) bucket.tokens -= cost;
    const deficit = allowed ? 0 : cost - bucket.tokens;
    return {
      allowed, limit: this.limit, remaining: Math.floor(bucket.tokens),
      reset: timestamp + this.timeToFull(bucket),
      retryAfter: allowed ? 0 : Math.ceil((deficit / this.refill) * this.window),
    };
  }
  /** Reads the bucket state without consuming tokens. */
  peek(key: string): RateLimitResult {
    const timestamp = this.timestamp();
    const bucket = this.bucket(key, timestamp);
    if (!bucket) {
      return { allowed: false, limit: this.limit, remaining: 0, reset: timestamp + this.window, retryAfter: this.window };
    }
    const deficit = Math.max(0, 1 - bucket.tokens);
    return {
      allowed: deficit === 0, limit: this.limit, remaining: Math.floor(bucket.tokens),
      reset: timestamp + this.timeToFull(bucket),
      retryAfter: deficit === 0 ? 0 : Math.ceil((deficit / this.refill) * this.window),
    };
  }
  /** Clears one key, or every bucket when the key is omitted. */
  reset(key?: string): void { if (key === undefined) this.buckets.clear(); else this.buckets.delete(key); }
  get size(): number { return this.buckets.size; }
  private timestamp(): number {
    const timestamp = this.now();
    if (!Number.isFinite(timestamp)) throw new Error('Clock rate limiter harus menghasilkan timestamp finite.');
    return timestamp;
  }
  private bucket(key: string, timestamp: number): Bucket | undefined {
    if (typeof key !== 'string' || key.length === 0) throw new TypeError('Key rate limiter wajib berupa string non-kosong.');
    const existing = this.buckets.get(key);
    if (!existing) {
      this.pruneFullBuckets(timestamp);
      if (this.buckets.size >= this.maxBuckets) return undefined;
      const created: Bucket = { tokens: this.limit, updatedAt: timestamp };
      this.buckets.set(key, created);
      return created;
    }
    const elapsed = Math.max(0, timestamp - existing.updatedAt);
    existing.tokens = Math.min(this.limit, existing.tokens + (elapsed / this.window) * this.refill);
    existing.updatedAt = timestamp;
    return existing;
  }
  private pruneFullBuckets(timestamp: number): void {
    for (const [key, bucket] of this.buckets) {
      const elapsed = Math.max(0, timestamp - bucket.updatedAt);
      const replenished = Math.min(this.limit, bucket.tokens + (elapsed / this.window) * this.refill);
      if (replenished >= this.limit) this.buckets.delete(key);
    }
  }
  private timeToFull(bucket: Bucket): number {
    return Math.ceil(((this.limit - bucket.tokens) / this.refill) * this.window);
  }
}
/** Standard rate-limit headers for a response. */
export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    'x-ratelimit-limit': String(result.limit),
    'x-ratelimit-remaining': String(result.remaining),
    'x-ratelimit-reset': String(Math.ceil(result.reset / 1000)),
  };
  if (!result.allowed) headers['retry-after'] = String(Math.ceil(result.retryAfter / 1000));
  return headers;
}
