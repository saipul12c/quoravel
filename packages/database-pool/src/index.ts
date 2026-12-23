/**
 * @quoravel/database-pool
 *
 * Pool koneksi generik yang isomorphic: tanpa timer, resource idle yang
 * kedaluwarsa dibersihkan saat diambil kembali.
 */

export interface PoolOptions<T> {
  /** Membuat resource baru (koneksi). */
  readonly create: () => T | Promise<T>;
  /** Menutup resource saat dibuang atau pool di-drain. */
  readonly destroy?: (resource: T) => void | Promise<void>;
  /** Memeriksa resource sebelum dipakai ulang. Default selalu valid. */
  readonly validate?: (resource: T) => boolean;
  /** Batas resource aktif + idle. Default `10`. */
  readonly max?: number;
  /** Jumlah resource idle yang dipertahankan saat pembersihan. Default `0`. */
  readonly min?: number;
  /** Umur maksimum resource idle. Default tanpa batas. */
  readonly idleTimeoutMs?: number;
}

export interface PoolStats {
  readonly size: number;
  readonly idle: number;
  readonly active: number;
  readonly waiting: number;
  readonly created: number;
  readonly destroyed: number;
}

interface IdleResource<T> {
  readonly resource: T;
  readonly returnedAt: number;
}

interface Waiter<T> {
  readonly resolve: (resource: T) => void;
  readonly reject: (error: unknown) => void;
}

export class ConnectionPool<T> {
  private readonly idle: IdleResource<T>[] = [];
  private readonly active = new Set<T>();
  private readonly waiters: Waiter<T>[] = [];
  private size = 0;
  private created = 0;
  private destroyed = 0;
  private closed = false;

  constructor(private readonly options: PoolOptions<T>) {
    const max = options.max ?? 10;
    const min = options.min ?? 0;
    if (!Number.isInteger(max) || max < 1) {
      throw new Error('Batas maksimum pool harus bilangan bulat positif.');
    }
    if (!Number.isInteger(min) || min < 0 || min > max) {
      throw new Error('Batas minimum resource idle harus bilangan bulat antara 0 dan max.');
    }
    if (options.idleTimeoutMs !== undefined &&
      (!Number.isFinite(options.idleTimeoutMs) || options.idleTimeoutMs < 0)) {
      throw new Error('idleTimeoutMs harus berupa angka finite non-negatif.');
    }
  }

  get max(): number {
    return this.options.max ?? 10;
  }

  get min(): number {
    return this.options.min ?? 0;
  }

  /** Mengambil resource; menunggu bila pool penuh dan semuanya dipakai. */
  async acquire(): Promise<T> {
    if (this.closed) throw new Error('Pool sudah ditutup.');

    while (true) {
      const entry = this.idle.pop();
      if (!entry) break;
      if (this.isExpired(entry) || !this.isValid(entry.resource)) {
        await this.destroy(entry.resource);
        continue;
      }
      this.active.add(entry.resource);
      return entry.resource;
    }

    if (this.size < this.max) {
      // Reserve capacity before awaiting create(), otherwise concurrent
      // acquire() calls can all pass the limit check at the same time.
      this.size++;
      let resource: T;
      try {
        resource = await this.options.create();
      } catch (error) {
        this.size--;
        this.wakeWaiter();
        throw error;
      }
      this.created++;
      if (this.closed) {
        await this.destroy(resource);
        throw new Error('Pool ditutup saat resource sedang dibuat.');
      }
      this.active.add(resource);
      return resource;
    }

    return new Promise<T>((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }

  /** Mengembalikan resource ke pool (atau meneruskannya ke penunggu). */
  release(resource: T): void {
    if (!this.active.delete(resource)) return;

    if (this.closed) {
      void this.destroy(resource);
      return;
    }

    const waiter = this.waiters.shift();
    if (waiter) {
      this.active.add(resource);
      waiter.resolve(resource);
      return;
    }

    this.idle.push({ resource, returnedAt: Date.now() });
    this.trim();
  }

  /** Membuang resource yang dianggap rusak. */
  async discard(resource: T): Promise<void> {
    if (this.active.delete(resource)) await this.destroy(resource);
  }

  /** Acquire + release otomatis, aman saat callback melempar error. */
  async use<TResult>(callback: (resource: T) => TResult | Promise<TResult>): Promise<TResult> {
    const resource = await this.acquire();
    try {
      return await callback(resource);
    } finally {
      this.release(resource);
    }
  }

  stats(): PoolStats {
    return {
      size: this.size,
      idle: this.idle.length,
      active: this.active.size,
      waiting: this.waiters.length,
      created: this.created,
      destroyed: this.destroyed,
    };
  }

  /** Menutup pool: penunggu ditolak dan resource idle dihancurkan. */
  async drain(): Promise<void> {
    this.closed = true;
    for (const waiter of this.waiters.splice(0)) {
      waiter.reject(new Error('Pool ditutup saat menunggu resource.'));
    }
    for (const entry of this.idle.splice(0)) await this.destroy(entry.resource);
  }

  private trim(): void {
    while (this.idle.length > this.min) {
      const entry = this.idle[0];
      if (!entry || !this.isExpired(entry)) return;
      this.idle.shift();
      void this.destroy(entry.resource);
    }
  }

  private isValid(resource: T): boolean {
    const validate = this.options.validate;
    if (!validate) return true;
    try {
      return validate(resource);
    } catch {
      return false;
    }
  }

  private wakeWaiter(): void {
    if (this.closed || this.waiters.length === 0 || this.size >= this.max) return;
    const waiter = this.waiters.shift();
    if (!waiter) return;
    void this.acquire().then(waiter.resolve, (error: unknown) => {
      waiter.reject(error);
      this.wakeWaiter();
    });
  }

  private isExpired(entry: IdleResource<T>): boolean {
    const timeout = this.options.idleTimeoutMs;
    return timeout !== undefined && Date.now() - entry.returnedAt >= timeout;
  }

  private async destroy(resource: T): Promise<void> {
    this.size = Math.max(0, this.size - 1);
    this.destroyed++;
    const destroy = this.options.destroy;
    if (destroy) await destroy(resource);
  }
}

export function createConnectionPool<T>(options: PoolOptions<T>): ConnectionPool<T> {
  return new ConnectionPool(options);
}
