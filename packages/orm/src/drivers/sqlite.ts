import { resolve } from 'node:path';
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

const migrationQueues = new Map<string, Promise<void>>();
let memoryDatabaseId = 0;

/** SQLite driver backed by the optional `better-sqlite3` peer dependency. */
export class SqliteDriver implements DatabaseDriver {
  readonly dialect = 'sqlite' as const;
  private depth = 0;

  constructor(
    private readonly db: SqliteDatabase,
    private readonly migrationLockKey: string = `:memory:${++memoryDatabaseId}`,
  ) {}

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
    const lockKey = database === ':memory:' ? `:memory:${++memoryDatabaseId}` : resolve(database);
    return new SqliteDriver(new Database(database), lockKey);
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

  /**
   * Serializes migrations within this process and takes SQLite's RESERVED
   * write lock across processes before the migrator reads applied migrations.
   * Nested Connection.transaction() calls use savepoints inside this lock.
   */
  async withMigrationLock<T>(fn: () => Promise<T>): Promise<T> {
    const previous = migrationQueues.get(this.migrationLockKey) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolveGate) => {
      release = resolveGate;
    });
    const queued = previous.then(() => gate);
    migrationQueues.set(this.migrationLockKey, queued);

    await previous;
    try {
      this.db.exec('BEGIN IMMEDIATE');
      this.depth++;
      try {
        const result = await fn();
        this.db.exec('COMMIT');
        return result;
      } catch (error) {
        try {
          this.db.exec('ROLLBACK');
        } catch {
          // Preserve the original migration error if rollback also fails.
        }
        throw error;
      } finally {
        this.depth--;
      }
    } finally {
      release();
      if (migrationQueues.get(this.migrationLockKey) === queued) {
        migrationQueues.delete(this.migrationLockKey);
      }
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}
