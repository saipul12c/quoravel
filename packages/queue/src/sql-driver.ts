import { randomUUID } from 'node:crypto';
import type { LeasedQueueDriver, QueueClaim, QueueDriver, QueuedJob } from './index.js';

export interface SqlQueueSqlDriver {
  readonly dialect: 'sqlite' | 'postgres';
  execute(sql: string, params?: readonly unknown[]): Promise<number>;
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<T[]>;
  transaction<T>(callback: (driver: SqlQueueSqlDriver) => Promise<T>): Promise<T>;
}
export interface SqlQueueDriverOptions { tableName?: string; clock?: () => number; }

function assertJob(value: unknown): asserts value is QueuedJob {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Queued job harus berupa object.');
  const job = value as Record<string, unknown>;
  if (typeof job.id !== 'string' || !job.id.trim() || job.id.length > 200) throw new TypeError('Job id tidak valid.');
  if (typeof job.name !== 'string' || !job.name.trim() || job.name.length > 200) throw new TypeError('Job name tidak valid.');
  if (!Number.isSafeInteger(job.attempts) || (job.attempts as number) < 0) throw new TypeError('Job attempts tidak valid.');
  if (!Number.isSafeInteger(job.maxAttempts) || (job.maxAttempts as number) < 1 || (job.attempts as number) >= (job.maxAttempts as number)) throw new TypeError('Job maxAttempts tidak valid.');
  if (typeof job.availableAt !== 'number' || !Number.isFinite(job.availableAt) || job.availableAt < 0) throw new TypeError('Job availableAt tidak valid.');
}
function decodeJob(row: Record<string, unknown>): QueuedJob {
  if (typeof row.job_id !== 'string' || typeof row.job_name !== 'string' || typeof row.data_json !== 'string' ||
      typeof row.attempts !== 'number' || typeof row.max_attempts !== 'number' || typeof row.available_at !== 'number') {
    throw new TypeError('Baris SQL queue memiliki kolom yang tidak valid.');
  }
  let data: unknown;
  try { data = JSON.parse(row.data_json); } catch { throw new TypeError('Payload job tersimpan bukan JSON valid.'); }
  const job = { id: row.job_id, name: row.job_name, data, attempts: row.attempts, maxAttempts: row.max_attempts, availableAt: row.available_at };
  assertJob(job);
  return job;
}

/**
 * Persistent queue driver. PostgreSQL claims use FOR UPDATE SKIP LOCKED.
 * SQLite uses a transactional select/delete pair; hosts must configure write
 * locking and retry SQLITE_BUSY. Handlers always run outside DB transactions.
 */
export class SqlQueueDriver implements LeasedQueueDriver {
  readonly #table: string;
  readonly #clock: () => number;
  constructor(private readonly driver: SqlQueueSqlDriver, options: SqlQueueDriverOptions = {}) {
    const table = options.tableName ?? 'quoravel_queue_jobs';
    if (!/^[a-z_][a-z0-9_]{0,62}$/.test(table)) throw new TypeError('Nama tabel queue harus berupa identifier SQL sederhana.');
    if (!driver || !['sqlite', 'postgres'].includes(driver.dialect)) throw new TypeError('Driver queue harus menggunakan dialect sqlite atau postgres.');
    this.#table = table;
    this.#clock = options.clock ?? Date.now;
    if (typeof this.#clock !== 'function') throw new TypeError('Clock SQL queue harus berupa fungsi.');
  }
  async ensureSchema(): Promise<void> {
    await this.driver.execute(`CREATE TABLE IF NOT EXISTS "${this.#table}" (
      job_id TEXT PRIMARY KEY, job_name TEXT NOT NULL, data_json TEXT NOT NULL,
      attempts INTEGER NOT NULL CHECK (attempts >= 0), max_attempts INTEGER NOT NULL CHECK (max_attempts >= 1),
      available_at BIGINT NOT NULL, created_at BIGINT NOT NULL
    )`);
    await this.driver.execute(`CREATE INDEX IF NOT EXISTS "${this.#table}_available_idx" ON "${this.#table}" (available_at, created_at, job_id)`);
    await this.driver.execute(`CREATE TABLE IF NOT EXISTS "${this.#table}_claims" (
      job_id TEXT PRIMARY KEY, lease_token TEXT NOT NULL, lease_until BIGINT NOT NULL
    )`);
    await this.driver.execute(`CREATE INDEX IF NOT EXISTS "${this.#table}_claims_expiry_idx" ON "${this.#table}_claims" (lease_until)`);
  }
  async push(job: QueuedJob): Promise<void> {
    assertJob(job);
    let data: string | undefined;
    try { data = JSON.stringify(job.data); } catch { throw new TypeError('Payload job harus dapat diserialisasi sebagai JSON.'); }
    if (typeof data !== 'string') throw new TypeError('Payload job harus menghasilkan JSON.');
    const p = this.driver.dialect === 'postgres' ? ['$1','$2','$3','$4','$5','$6','$7'] : ['?','?','?','?','?','?','?'];
    await this.driver.execute(`INSERT INTO "${this.#table}" (job_id, job_name, data_json, attempts, max_attempts, available_at, created_at) VALUES (${p.join(', ')})`,
      [job.id, job.name, data, job.attempts, job.maxAttempts, job.availableAt, this.#clock()]);
  }
  async pop(): Promise<QueuedJob | undefined> {
    return this.driver.transaction(async (tx) => {
      const pg = tx.dialect === 'postgres';
      const rows = await tx.query<Record<string, unknown>>(
        `SELECT job_id, job_name, data_json, attempts, max_attempts, available_at FROM "${this.#table}" WHERE available_at <= ${pg ? '$1' : '?'} ORDER BY available_at, created_at, job_id LIMIT 1${pg ? ' FOR UPDATE SKIP LOCKED' : ''}`,
        [Date.now()]);
      if (!rows.length) return undefined;
      const job = decodeJob(rows[0]!);
      const deleted = await tx.execute(`DELETE FROM "${this.#table}" WHERE job_id = ${pg ? '$1' : '?'}`, [job.id]);
      return deleted === 1 ? job : undefined;
    });
  }
  /** Atomically claim a due job; expired claims are eligible for recovery. */
  async claim(leaseMs: number): Promise<QueueClaim | undefined> {
    if (!Number.isSafeInteger(leaseMs) || leaseMs < 1 || leaseMs > 86_400_000) throw new RangeError('leaseMs harus antara 1 ms dan 24 jam.');
    const now = this.#clock();
    if (!Number.isFinite(now)) throw new RangeError('Clock SQL queue harus menghasilkan angka finite.');
    return this.driver.transaction(async (tx) => {
      const pg = tx.dialect === 'postgres';
      const p = (index: number): string => pg ? `${index}` : '?';
      const rows = await tx.query<Record<string, unknown>>(
        `SELECT j.job_id, j.job_name, j.data_json, j.attempts, j.max_attempts, j.available_at
         FROM "${this.#table}" j LEFT JOIN "${this.#table}_claims" c ON c.job_id = j.job_id
         WHERE j.available_at <= ${p(1)} AND (c.job_id IS NULL OR c.lease_until <= ${p(1)})
         ORDER BY j.available_at, j.created_at, j.job_id LIMIT 1${pg ? ' FOR UPDATE OF j SKIP LOCKED' : ''}`,
        [now],
      );
      if (!rows.length) return undefined;
      const job = decodeJob(rows[0]!);
      const token = randomUUID();
      const leaseUntil = now + leaseMs;
      await tx.execute(`INSERT INTO "${this.#table}_claims" (job_id, lease_token, lease_until)
        VALUES (${p(1)}, ${p(2)}, ${p(3)})
        ON CONFLICT (job_id) DO UPDATE SET lease_token = ${p(2)}, lease_until = ${p(3)}`,
        [job.id, token, leaseUntil]);
      return { job, token, leaseUntil };
    });
  }

  /** Acknowledge only while the caller still owns an unexpired lease. */
  async acknowledge(id: string, token: string): Promise<boolean> {
    return this.driver.transaction(async (tx) => {
      const pg = tx.dialect === 'postgres';
      const p = (index: number): string => pg ? `${index}` : '?';
      const now = this.#clock();
      const deleted = await tx.execute(
        `DELETE FROM "${this.#table}" WHERE job_id = ${p(1)} AND EXISTS (
          SELECT 1 FROM "${this.#table}_claims" WHERE job_id = ${p(1)} AND lease_token = ${p(2)} AND lease_until > ${p(3)}
        )`, [id, token, now],
      );
      await tx.execute(`DELETE FROM "${this.#table}_claims" WHERE job_id = ${p(1)} AND lease_token = ${p(2)}`, [id, token]);
      return deleted === 1;
    });
  }

  /** Reschedule a failed attempt and release its lease atomically. */
  async retryClaim(job: QueuedJob, token: string): Promise<boolean> {
    assertJob(job);
    const pg = this.driver.dialect === 'postgres';
    const p = (index: number): string => pg ? `${index}` : '?';
    return this.driver.transaction(async (tx) => {
      const now = this.#clock();
      const updated = await tx.execute(
        `UPDATE "${this.#table}" SET attempts = ${p(1)}, available_at = ${p(2)}
         WHERE job_id = ${p(3)} AND EXISTS (SELECT 1 FROM "${this.#table}_claims"
         WHERE job_id = ${p(3)} AND lease_token = ${p(4)} AND lease_until > ${p(5)})`,
        [job.attempts, job.availableAt, job.id, token, now],
      );
      await tx.execute(`DELETE FROM "${this.#table}_claims" WHERE job_id = ${p(1)} AND lease_token = ${p(2)}`, [job.id, token]);
      return updated === 1;
    });
  }

  async size(): Promise<number> {
    const rows = await this.driver.query<{ count: number | string }>(`SELECT COUNT(*) AS count FROM "${this.#table}"`);
    const count = Number(rows[0]?.count);
    if (!Number.isSafeInteger(count) || count < 0) throw new TypeError('Jumlah job SQL tidak valid.');
    return count;
  }
  async clear(): Promise<void> {
    await this.driver.execute(`DELETE FROM "${this.#table}_claims"`);
    await this.driver.execute(`DELETE FROM "${this.#table}"`);
  }
}
