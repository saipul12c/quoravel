import type { DatabaseDriver } from '../types.js';

interface PgResult {
  rows: unknown[];
  rowCount: number | null;
}

interface PgClientLike {
  query(text: string, values?: unknown[]): Promise<PgResult>;
  release(): void;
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

class PgClientDriver implements DatabaseDriver {
  readonly dialect = 'postgres' as const;
  // The owning PostgresDriver has already issued BEGIN before exposing this
  // transaction-scoped driver. Nested Connection.transaction() calls must
  // therefore use SAVEPOINT, not issue a second BEGIN on the same client.
  private depth = 1;

  constructor(private readonly client: PgClientLike) {}

  placeholder(index: number): string {
    return `$${index}`;
  }

  async query<T = Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    const result = await this.client.query(sql, [...params]);
    return result.rows as T[];
  }

  async execute(sql: string, params: readonly unknown[] = []): Promise<number> {
    const result = await this.client.query(sql, [...params]);
    return result.rowCount ?? 0;
  }

  async transaction<T>(fn: (driver: DatabaseDriver) => Promise<T>): Promise<T> {
    const savepoint = `q_sp_${this.depth}`;
    if (this.depth === 0) await this.client.query('BEGIN');
    else await this.client.query(`SAVEPOINT ${savepoint}`);
    this.depth++;

    try {
      const result = await fn(this);
      this.depth--;
      if (this.depth === 0) await this.client.query('COMMIT');
      else await this.client.query(`RELEASE SAVEPOINT ${savepoint}`);
      return result;
    } catch (error) {
      this.depth--;
      if (this.depth === 0) await this.client.query('ROLLBACK');
      else await this.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      throw error;
    }
  }

  async close(): Promise<void> {
    this.client.release();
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
    try {
      await client.query('BEGIN');
      const result = await fn(driver);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Holds a session-level advisory lock on a dedicated pooled client while
   * `fn` runs (used by the migrator to serialize concurrent runs).
   */
  async withAdvisoryLock<T>(key: number, fn: () => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('select pg_advisory_lock($1)', [key]);
      try {
        return await fn();
      } finally {
        await client.query('select pg_advisory_unlock($1)', [key]);
      }
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
