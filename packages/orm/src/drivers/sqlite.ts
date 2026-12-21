import type { DatabaseDriver } from '../types.js';

interface Statement {
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
}

interface SqliteDatabase {
  prepare(sql: string): Statement;
  exec(sql: string): void;
  close(): void;
}

interface SqliteConstructor {
  new (filename: string): SqliteDatabase;
}

/** SQLite driver backed by the optional `better-sqlite3` peer dependency. */
export class SqliteDriver implements DatabaseDriver {
  readonly dialect = 'sqlite' as const;
  private depth = 0;

  constructor(private readonly db: SqliteDatabase) {}

  static async connect(database: string): Promise<SqliteDriver> {
    const { loadOptionalModule } = await import('../load-module.js');
    let Database: SqliteConstructor;
    try {
      const mod = await loadOptionalModule<{ default?: SqliteConstructor } & SqliteConstructor>(
        'better-sqlite3',
      );
      Database = mod.default ?? mod;
    } catch (cause) {
      throw new Error(
        'Driver SQLite membutuhkan paket "better-sqlite3". Jalankan: npm install better-sqlite3',
        { cause },
      );
    }
    return new SqliteDriver(new Database(database));
  }

  placeholder(_index: number): string {
    return '?';
  }

  async query<T = Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    return this.db.prepare(sql).all(...params) as T[];
  }

  async execute(sql: string, params: readonly unknown[] = []): Promise<number> {
    return this.db.prepare(sql).run(...params).changes;
  }

  async transaction<T>(fn: (driver: DatabaseDriver) => Promise<T>): Promise<T> {
    const savepoint = `q_sp_${this.depth}`;
    if (this.depth === 0) this.db.exec('BEGIN');
    else this.db.exec(`SAVEPOINT ${savepoint}`);
    this.depth++;

    try {
      const result = await fn(this);
      this.depth--;
      if (this.depth === 0) this.db.exec('COMMIT');
      else this.db.exec(`RELEASE ${savepoint}`);
      return result;
    } catch (error) {
      this.depth--;
      if (this.depth === 0) this.db.exec('ROLLBACK');
      else this.db.exec(`ROLLBACK TO ${savepoint}`);
      throw error;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}
