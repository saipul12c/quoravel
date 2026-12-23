/**
 * @quoravel/quotas
 *
 * Pelacakan kuota per resource dengan batas opsional per jendela waktu.
 */

export interface QuotaLimit {
  readonly resource: string;
  /** Maksimum pemakaian; gunakan `Number.POSITIVE_INFINITY` untuk tanpa batas. */
  readonly limit: number;
  /** Jendela rolling dalam milidetik; tanpa nilai berarti tidak pernah reset. */
  readonly windowMs?: number;
}

export interface QuotaUsage {
  readonly resource: string;
  readonly used: number;
  readonly limit: number;
  readonly remaining: number;
  readonly resetsAt?: string;
}

export class QuotaExceededError extends Error {
  constructor(
    readonly resource: string,
    readonly limit: number,
    readonly requested: number,
  ) {
    super(`Kuota "${resource}" terlampaui: diminta ${requested}, batas ${limit}.`);
    this.name = 'QuotaExceededError';
  }
}

interface UsageRecord {
  used: number;
  windowStart: number;
}

export class QuotaManager {
  private readonly limits = new Map<string, QuotaLimit>();
  private readonly usage = new Map<string, UsageRecord>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  define(limit: QuotaLimit): this {
    if (!limit.resource.trim()) throw new Error('Nama resource kuota tidak boleh kosong.');
    if (Number.isNaN(limit.limit) || limit.limit < 0) throw new Error('Batas kuota harus non-negatif atau Infinity.');
    if (limit.windowMs !== undefined && (!Number.isFinite(limit.windowMs) || limit.windowMs <= 0)) {
      throw new Error('Jendela kuota harus berupa angka finite yang positif.');
    }
    this.limits.set(limit.resource, limit);
    return this;
  }

  has(resource: string): boolean {
    return this.limits.has(resource);
  }

  consume(resource: string, amount = 1): QuotaUsage {
    this.validateAmount(amount);
    const limit = this.requireLimit(resource);
    const record = this.currentRecord(resource, limit);
    if (record.used + amount > limit.limit) throw new QuotaExceededError(resource, limit.limit, amount);
    record.used += amount;
    return this.usageOf(resource);
  }

  release(resource: string, amount = 1): QuotaUsage {
    this.validateAmount(amount);
    const limit = this.requireLimit(resource);
    const record = this.currentRecord(resource, limit);
    record.used = Math.max(0, record.used - amount);
    return this.usageOf(resource);
  }

  canConsume(resource: string, amount = 1): boolean {
    this.validateAmount(amount);
    return this.usageOf(resource).remaining >= amount;
  }

  usageOf(resource: string): QuotaUsage {
    const limit = this.requireLimit(resource);
    const record = this.currentRecord(resource, limit);
    return {
      resource,
      used: record.used,
      limit: limit.limit,
      remaining: Math.max(0, limit.limit - record.used),
      ...(limit.windowMs === undefined
        ? {}
        : { resetsAt: new Date(record.windowStart + limit.windowMs).toISOString() }),
    };
  }

  reset(resource?: string): void {
    if (resource === undefined) this.usage.clear();
    else this.usage.delete(resource);
  }

  private validateAmount(amount: number): void {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error('Jumlah kuota harus bilangan bulat positif yang aman.');
    }
  }

  private requireLimit(resource: string): QuotaLimit {
    const limit = this.limits.get(resource);
    if (!limit) throw new Error(`Kuota "${resource}" belum didefinisikan.`);
    return limit;
  }

  private currentRecord(resource: string, limit: QuotaLimit): UsageRecord {
    const now = this.now();
    const existing = this.usage.get(resource);
    if (existing === undefined || (limit.windowMs !== undefined && now - existing.windowStart >= limit.windowMs)) {
      const fresh: UsageRecord = { used: 0, windowStart: now };
      this.usage.set(resource, fresh);
      return fresh;
    }
    return existing;
  }
}
