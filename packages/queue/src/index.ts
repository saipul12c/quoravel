import { randomUUID } from 'node:crypto';

/**
 * @quoravel/queue
 *
 * In-process job queue with retries and delayed jobs. Drivers are
 * pluggable (`QueueDriver`) so Redis or database-backed queues can be added
 * without changing job handlers.
 */

export interface QueuedJob {
  id: string;
  name: string;
  data: unknown;
  /** Number of failed attempts so far. */
  attempts: number;
  maxAttempts: number;
  /** Epoch milliseconds when the job becomes available. */
  availableAt: number;
}

export interface Job<TData = unknown> {
  id: string;
  name: string;
  data: TData;
  /** 1-based attempt number for the current run. */
  attempts: number;
  maxAttempts: number;
}

export type JobHandler<TData = unknown> = (
  data: TData,
  job: Job<TData>,
) => void | Promise<void>;

export interface PushOptions {
  delayMs?: number;
  maxAttempts?: number;
}

export interface FailedJob {
  job: QueuedJob;
  error: unknown;
  failedAt: number;
}

export interface QueueDriver {
  push(job: QueuedJob): void | Promise<void>;
  pop(): QueuedJob | undefined | Promise<QueuedJob | undefined>;
  size(): number | Promise<number>;
  clear(): void | Promise<void>;
}

/** A job claimed by a worker. Tokens fence acknowledgements from stale workers. */
export interface QueueClaim {
  job: QueuedJob;
  token: string;
  leaseUntil: number;
}

/** Optional reliable-delivery contract. Drivers without it retain legacy pop semantics. */
export interface LeasedQueueDriver extends QueueDriver {
  claim(leaseMs: number): QueueClaim | undefined | Promise<QueueClaim | undefined>;
  acknowledge(id: string, token: string): boolean | Promise<boolean>;
  retryClaim(job: QueuedJob, token: string): boolean | Promise<boolean>;
}

export class MemoryQueueDriver implements QueueDriver {
  private jobs: QueuedJob[] = [];
  private readonly clock: () => number;

  constructor(clock: () => number = Date.now) {
    if (typeof clock !== 'function') throw new TypeError('Clock queue harus berupa fungsi.');
    this.clock = clock;
  }

  push(job: QueuedJob): void {
    this.jobs.push(cloneJob(job));
    this.jobs.sort((a, b) => a.availableAt - b.availableAt);
  }

  pop(): QueuedJob | undefined {
    const now = this.clock();
    const index = this.jobs.findIndex((job) => job.availableAt <= now);
    if (index < 0) return undefined;
    const [job] = this.jobs.splice(index, 1);
    return job ? cloneJob(job) : undefined;
  }

  size(): number {
    return this.jobs.length;
  }

  clear(): void {
    this.jobs = [];
  }
}

export interface QueueOptions {
  /** Base delay between retries. Default `1000` ms. */
  retryDelayMs?: number;
  /** Visibility lease for drivers implementing LeasedQueueDriver. Default 60 seconds. */
  leaseMs?: number;
  clock?: () => number;
}

function createJobId(): string {
  // IDs must remain unique across processes when a persistent driver is used.
  return `job_${randomUUID()}`;
}

function clonePayload(value: unknown, seen = new WeakMap<object, unknown>()): unknown {
  if (value === null || typeof value !== 'object') return value;
  const cached = seen.get(value);
  if (cached !== undefined) return cached;
  if (value instanceof Date) return new Date(value);
  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    seen.set(value, copy);
    for (const item of value) copy.push(clonePayload(item, seen));
    return copy;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  const copy: Record<string, unknown> = Object.create(prototype) as Record<string, unknown>;
  seen.set(value, copy);
  for (const [key, item] of Object.entries(value)) {
    // Assignment to `__proto__` invokes Object.prototype's legacy setter.
    // Define an own data property so untrusted JSON keys remain inert data.
    Object.defineProperty(copy, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: clonePayload(item, seen),
    });
  }
  return copy;
}

function cloneJob(job: QueuedJob): QueuedJob {
  return { ...job, data: clonePayload(job.data) };
}

function assertNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} harus berupa angka finite yang tidak negatif.`);
  }
}

export class Queue {
  private readonly handlers = new Map<string, JobHandler>();
  private readonly failures: FailedJob[] = [];
  private readonly driver: QueueDriver;
  private readonly retryDelayMs: number;
  private readonly clock: () => number;
  private readonly leaseMs: number;

  constructor(driver: QueueDriver = new MemoryQueueDriver(), options: QueueOptions = {}) {
    this.driver = driver;
    this.retryDelayMs = options.retryDelayMs ?? 1000;
    this.clock = options.clock ?? Date.now;
    this.leaseMs = options.leaseMs ?? 60_000;
    assertNonNegativeFinite(this.retryDelayMs, 'retryDelayMs');
    if (!Number.isSafeInteger(this.leaseMs) || this.leaseMs < 1) throw new RangeError('leaseMs harus berupa bilangan bulat positif.');
    if (typeof this.clock !== 'function') throw new TypeError('Clock queue harus berupa fungsi.');
  }

  private now(): number {
    const value = this.clock();
    if (!Number.isFinite(value)) throw new RangeError('Clock queue harus menghasilkan angka finite.');
    return value;
  }

  /** Registers (or replaces) a handler for a job name. */
  register<TData = unknown>(name: string, handler: JobHandler<TData>): this {
    if (typeof name !== 'string' || !name.trim()) throw new TypeError('Nama job wajib diisi.');
    if (typeof handler !== 'function') throw new TypeError('Handler job harus berupa fungsi.');
    this.handlers.set(name, handler as unknown as JobHandler);
    return this;
  }

  has(name: string): boolean {
    return this.handlers.has(name);
  }

  async push<TData>(name: string, data: TData, options: PushOptions = {}): Promise<string> {
    if (typeof name !== 'string' || !name.trim()) throw new TypeError('Nama job wajib diisi.');
    const delayMs = options.delayMs ?? 0;
    const maxAttempts = options.maxAttempts ?? 3;
    assertNonNegativeFinite(delayMs, 'delayMs');
    if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1) {
      throw new RangeError('maxAttempts harus berupa bilangan bulat positif.');
    }
    const id = createJobId();
    await this.driver.push({
      id,
      name,
      data: clonePayload(data),
      attempts: 0,
      maxAttempts,
      availableAt: this.now() + delayMs,
    });
    return id;
  }

  /** Runs up to `limit` available jobs. Returns how many were processed. */
  async process(limit = Number.POSITIVE_INFINITY): Promise<number> {
    if (limit !== Number.POSITIVE_INFINITY && (!Number.isSafeInteger(limit) || limit < 0)) {
      throw new RangeError('limit harus berupa bilangan bulat tidak negatif atau Infinity.');
    }
    let processed = 0;
    while (processed < limit) {
      const driver = this.driver as QueueDriver & Partial<LeasedQueueDriver>;
      if (typeof driver.claim === 'function' && typeof driver.acknowledge === 'function' && typeof driver.retryClaim === 'function') {
        const claim = await driver.claim(this.leaseMs);
        if (!claim) break;
        await this.runLeased(driver as LeasedQueueDriver, claim);
      } else {
        const job = await this.driver.pop();
        if (!job) break;
        await this.run(job);
      }
      processed++;
    }
    return processed;
  }

  async size(): Promise<number> {
    return this.driver.size();
  }

  failedJobs(): readonly FailedJob[] {
    return this.failures.map((failure) => ({ ...failure, job: cloneJob(failure.job) }));
  }

  retryFailed(): Promise<number> {
    return this.requeueFailures();
  }

  private async requeueFailures(): Promise<number> {
    const failures = this.failures.splice(0);
    let requeued = 0;

    for (let index = 0; index < failures.length; index++) {
      const failure = failures[index]!;
      try {
        // Explicit retry starts a fresh attempt cycle.
        await this.driver.push({ ...cloneJob(failure.job), attempts: 0, availableAt: this.now() });
        requeued++;
      } catch (error) {
        // Keep the current and remaining failures available for a later retry.
        this.failures.unshift(...failures.slice(index));
        throw error;
      }
    }

    return requeued;
  }

  async clear(): Promise<void> {
    await this.driver.clear();
    this.failures.length = 0;
  }

  private async runLeased(driver: LeasedQueueDriver, claim: QueueClaim): Promise<void> {
    const { job, token } = claim;
    const handler = this.handlers.get(job.name);
    if (!handler) {
      if (await driver.acknowledge(job.id, token)) this.fail(job, new Error(`Handler job "${job.name}" belum terdaftar.`));
      return;
    }
    const attempts = job.attempts + 1;
    const handlerData = clonePayload(job.data);
    const record: Job = { id: job.id, name: job.name, data: handlerData, attempts, maxAttempts: job.maxAttempts };
    let handlerError: unknown;
    let handlerFailed = false;
    try {
      await handler(handlerData, record);
    } catch (error) {
      handlerFailed = true;
      handlerError = error;
    }

    // Acknowledgement is deliberately outside the handler catch. If storage
    // fails after a successful side effect, leave the lease to expire instead
    // of misclassifying the completed handler as failed and scheduling a retry.
    if (!handlerFailed) {
      await driver.acknowledge(job.id, token);
      return;
    }

    if (attempts < job.maxAttempts) {
      const retry = { ...job, attempts, availableAt: this.now() + this.retryDelayMs * attempts };
      try {
        const scheduled = await driver.retryClaim(retry, token);
        if (!scheduled) return; // Lease expired or was taken over; a newer worker owns recovery.
      } catch (retryError) {
        if (await driver.acknowledge(job.id, token)) {
          this.fail({ ...job, attempts }, new AggregateError([handlerError, retryError], 'Job gagal dan retry tidak dapat dijadwalkan.'));
        }
      }
    } else if (await driver.acknowledge(job.id, token)) {
      this.fail({ ...job, attempts }, handlerError);
    }
  }

  private async run(job: QueuedJob): Promise<void> {
    const handler = this.handlers.get(job.name);
    if (!handler) {
      this.fail(job, new Error(`Handler job "${job.name}" belum terdaftar.`));
      return;
    }

    const attempts = job.attempts + 1;
    const handlerData = clonePayload(job.data);
    const record: Job = {
      id: job.id,
      name: job.name,
      data: handlerData,
      attempts,
      maxAttempts: job.maxAttempts,
    };

    try {
      await handler(handlerData, record);
    } catch (error) {
      if (attempts < job.maxAttempts) {
        try {
          await this.driver.push({
            ...job,
            attempts,
            availableAt: this.now() + this.retryDelayMs * attempts,
          });
        } catch (retryError) {
          this.fail(
            { ...job, attempts },
            new AggregateError([error, retryError], 'Job gagal dan retry tidak dapat dijadwalkan.'),
          );
        }
      } else {
        this.fail({ ...job, attempts }, error);
      }
    }
  }

  private fail(job: QueuedJob, error: unknown): void {
    this.failures.push({ job: cloneJob(job), error, failedAt: this.now() });
  }
}

export function createQueue(driver?: QueueDriver, options?: QueueOptions): Queue {
  return new Queue(driver, options);
}


export { SqlQueueDriver } from './sql-driver.js';
export type { SqlQueueDriverOptions, SqlQueueSqlDriver } from './sql-driver.js';
