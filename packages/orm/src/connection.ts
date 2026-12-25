import { PostgresDriver } from './drivers/postgres.js';
import { SqliteDriver } from './drivers/sqlite.js';
import { Grammar } from './grammar.js';
import { quoteIdentifier } from './grammar.js';
import { QueryBuilder } from './query-builder.js';
import type { Row } from './query-builder.js';
import type { DatabaseConfig, DatabaseDriver } from './types.js';

/**
 * A transaction receives a borrowed connection. Closing it must not close
 * the owning pool client or the shared SQLite database.
 */
class TransactionDriver implements DatabaseDriver {
  readonly dialect: DatabaseDriver['dialect'];

  constructor(private readonly inner: DatabaseDriver) {
    this.dialect = inner.dialect;
  }

  placeholder(index: number): string {
    return this.inner.placeholder(index);
  }

  query<T = Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    return this.inner.query<T>(sql, params);
  }

  execute(sql: string, params: readonly unknown[] = []): Promise<number> {
    return this.inner.execute(sql, params);
  }

  transaction<T>(fn: (driver: DatabaseDriver) => Promise<T>): Promise<T> {
    return this.inner.transaction((driver) => fn(new TransactionDriver(driver as DatabaseDriver)));
  }

  async close(): Promise<void> {
    // The outer Connection owns the physical connection lifecycle.
  }
}

/** A database connection: a driver plus its SQL grammar. */
export class Connection {
  readonly grammar: Grammar;

  constructor(readonly driver: DatabaseDriver) {
    this.grammar = new Grammar(driver);
  }

  static async open(config: DatabaseConfig): Promise<Connection> {
    if (config.driver === 'sqlite') {
      return new Connection(await SqliteDriver.connect(config.database));
    }
    return new Connection(await PostgresDriver.connect(config.url));
  }

  table<TRow = Row>(name: string): QueryBuilder<TRow> {
    // Validate eagerly so an unsafe table name never reaches the grammar.
    quoteIdentifier(name);
    return new QueryBuilder<TRow>(this, {
      table: name,
      columns: [],
      wheres: [],
      orders: [],
    });
  }

  async raw<T = Row>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    return this.driver.query<T>(sql, params);
  }

  async statement(sql: string, params: readonly unknown[] = []): Promise<number> {
    return this.driver.execute(sql, params);
  }

  async transaction<T>(fn: (connection: Connection) => Promise<T>): Promise<T> {
    return this.driver.transaction((driver) =>
      fn(new Connection(new TransactionDriver(driver as DatabaseDriver))),
    );
  }

  async close(): Promise<void> {
    await this.driver.close();
  }
}
