import type { DatabaseDriver } from '../types.js';

interface PgResult {
  rows: unknown[];
  rowCount: number | null;
}

interface PgClientLike {
  query(text: string, values?: unknown[]): Promise<PgResult>;
  release(error?: Error): void;
}

interface PgPoolLike {
  query(text: string, values?: unknown[]): Promise<PgResult>;
  connect(): Promise<PgClientLike>;
  end(): Promise<void>;
}

interface PgModule {
  Pool: new (config: { connectionString: string }) => PgPoolLike;
  default?: { Pool: new (config: { connectionString: string }) => PgPoolLike };
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

class PgClientDriver implements DatabaseDriver {
  readonly dialect = 'postgres' as const;
  private depth = 1;
  private failure: Error | undefined;

  constructor(private readonly client: PgClientLike) {}

  assertHealthy(): void {
    if (this.failure) {
      throw new Error('Transaksi PostgreSQL tidak dapat dilanjutkan setelah kegagalan savepoint.', {
        cause: this.failure,
      });
    }
  }

  placeholder(index: number): string {
    return `$${index}`;
  }

  async query<T = Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    this.assertHealthy();
    try {
      const result = await this.client.query(sql, [...params]);
      return result.rows as T[];
    } catch (error) {
      this.failure ??= asError(error);
      throw error;
    }
  }

  async execute(sql: string, params: readonly unknown[] = []): Promise<number> {
    this.assertHealthy();
    try {
      const result = await this.client.query(sql, [...params]);
      return result.rowCount ?? 0;
    } catch (error) {
      this.failure ??= asError(error);
      throw error;
    }
  }

  async transaction<T>(fn: (driver: DatabaseDriver) => Promise<T>): Promise<T> {
    this.assertHealthy();
    const parentDepth = this.depth;
    const previousFailure = this.failure;
    const savepoint = `q_sp_${parentDepth}`;
    try {
      if (parentDepth === 0) await this.client.query('BEGIN');
      else await this.client.query(`SAVEPOINT ${savepoint}`);
    } catch (error) {
      this.failure ??= asError(error);
      throw error;
    }
    this.depth = parentDepth + 1;

    try {
      const result = await fn(this);
      this.assertHealthy();
      if (parentDepth === 0) await this.client.query('COMMIT');
      else await this.client.query(`RELEASE SAVEPOINT ${savepoint}`);
      return result;
    } catch (error) {
      try {
        if (parentDepth === 0) {
          await this.client.query('ROLLBACK');
        } else {
          await this.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
          await this.client.query(`RELEASE SAVEPOINT ${savepoint}`);
        }
        this.failure = previousFailure;
      } catch (rollbackError) {
        this.failure = asError(rollbackError);
      }
      throw error;
    } finally {
      this.depth = parentDepth;
    }
  }

  async close(): Promise<void> {
    // PostgresDriver owns and releases the pooled client after the callback.
  }
}

/** PostgreSQL driver backed by the optional `pg` peer dependency. */
export class PostgresDriver implements DatabaseDriver {
  readonly dialect = 'postgres' as const;

  constructor(private readonly pool: PgPoolLike) {}

  static async connect(url: string): Promise<PostgresDriver> {
    const { loadOptionalModule } = await import('../load-module.js');
    let pg: PgModule;
    try {
      pg = await loadOptionalModule<PgModule>('pg');
    } catch (cause) {
      throw new Error('Driver PostgreSQL membutuhkan paket "pg". Jalankan: npm install pg', {
        cause,
      });
    }
    const Pool = pg.Pool ?? pg.default?.Pool;
    if (!Pool) throw new Error('Modul "pg" tidak mengekspor Pool.');
    return new PostgresDriver(new Pool({ connectionString: url }));
  }

  placeholder(index: number): string {
    return `$${index}`;
  }

  async query<T = Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    const result = await this.pool.query(sql, [...params]);
    return result.rows as T[];
  }

  async execute(sql: string, params: readonly unknown[] = []): Promise<number> {
    const result = await this.pool.query(sql, [...params]);
    return result.rowCount ?? 0;
  }

  async transaction<T>(fn: (driver: DatabaseDriver) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    const driver = new PgClientDriver(client);
    let releaseError: Error | undefined;
    try {
      await client.query('BEGIN');
      const result = await fn(driver);
      driver.assertHealthy();
      try {
        await client.query('COMMIT');
      } catch (commitError) {
        // A failed COMMIT can have an ambiguous outcome (for example, the
        // server may have committed before the connection was interrupted).
        // Never return this client to the pool as healthy.
        releaseError = asError(commitError);
        throw commitError;
      }
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError = asError(rollbackError);
      }
      throw error;
    } finally {
      client.release(releaseError);
    }
  }

  /**
   * Runs the callback on the same pooled client that owns the transaction-
   * scoped advisory lock. This avoids pool starvation/deadlock when max=1.
   */
  async withAdvisoryLock<T>(
    key: number,
    fn: (driver: DatabaseDriver) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    let releaseError: Error | undefined;
    try {
      await client.query('BEGIN');
      await client.query('select pg_advisory_xact_lock($1)', [key]);
      const driver = new PgClientDriver(client);
      const result = await fn(driver);
      // A callback may catch a nested transaction error. Do not commit if its
      // savepoint rollback failed and left the transaction unusable.
      driver.assertHealthy();
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError = asError(rollbackError);
      }
      throw error;
    } finally {
      client.release(releaseError);
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
