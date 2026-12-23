import { AsyncLocalStorage } from 'node:async_hooks';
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
  private readonly transactionContext = new AsyncLocalStorage<{ active: boolean; nestedBusy: boolean }>();
  private transactionTail: Promise<void> = Promise.resolve();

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
    if (!this.transactionContext.getStore()?.active) await this.transactionTail;
    return this.db.prepare(sql).all(...params) as T[];
  }

  async execute(sql: string, params: readonly unknown[] = []): Promise<number> {
    if (!this.transactionContext.getStore()?.active) await this.transactionTail;
    return this.db.prepare(sql).run(...params).changes;
  }

  async transaction<T>(fn: (driver: DatabaseDriver) => Promise<T>): Promise<T> {
    const parentContext = this.transactionContext.getStore();
    if (parentContext?.active) {
      if (parentContext.nestedBusy) {
        throw new Error('Transaksi nested SQLite harus dijalankan berurutan, bukan bersamaan.');
      }

      parentContext.nestedBusy = true;
      const nestedContext = { active: true, nestedBusy: false };
      const savepoint = `q_sp_${this.depth}`;
      try {
        this.db.exec(`SAVEPOINT ${savepoint}`);
        this.depth++;
        try {
          const result = await this.transactionContext.run(nestedContext, () => fn(this));
          this.db.exec(`RELEASE ${savepoint}`);
          return result;
        } catch (error) {
          try {
            this.db.exec(`ROLLBACK TO ${savepoint}`);
            this.db.exec(`RELEASE ${savepoint}`);
          } catch {
            // Preserve the original transaction error.
          }
          throw error;
        } finally {
          this.depth--;
        }
      } finally {
        nestedContext.active = false;
        parentContext.nestedBusy = false;
      }
    }

    return this.withTransactionLock(async () => {
      this.db.exec('BEGIN');
      this.depth = 1;
      const context = { active: true, nestedBusy: false };
      try {
        const result = await this.transactionContext.run(context, () => fn(this));
        this.db.exec('COMMIT');
        return result;
      } catch (error) {
        try {
          this.db.exec('ROLLBACK');
        } catch {
          // Preserve the original transaction error.
        }
        throw error;
      } finally {
        context.active = false;
        this.depth = 0;
      }
    });
  }

  /** Serializes top-level transactions and pauses unrelated queries until commit/rollback. */
  private async withTransactionLock<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.transactionTail;
    let release!: () => void;
    const gate = new Promise<void>((resolveGate) => {
      release = resolveGate;
    });
    const queued = previous.then(() => gate);
    this.transactionTail = queued;

    await previous;
    try {
      return await fn();
    } finally {
      release();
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
      return await this.withTransactionLock(async () => {
        this.db.exec('BEGIN IMMEDIATE');
        this.depth = 1;
        const context = { active: true, nestedBusy: false };
        try {
          const result = await this.transactionContext.run(context, fn);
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
          context.active = false;
          this.depth = 0;
        }
      });
    } finally {
      release();
      if (migrationQueues.get(this.migrationLockKey) === queued) {
        migrationQueues.delete(this.migrationLockKey);
      }
    }
  }

  async close(): Promise<void> {
    await this.transactionTail;
    this.db.close();
  }
}
