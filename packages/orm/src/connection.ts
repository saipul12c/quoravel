import { PostgresDriver } from './drivers/postgres.js';
import { SqliteDriver } from './drivers/sqlite.js';
import { Grammar } from './grammar.js';
import { quoteIdentifier } from './grammar.js';
import { QueryBuilder } from './query-builder.js';
import type { Row } from './query-builder.js';
import type { DatabaseConfig, DatabaseDriver } from './types.js';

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
    return this.driver.transaction((driver) => fn(new Connection(driver as DatabaseDriver)));
  }

  async close(): Promise<void> {
    await this.driver.close();
  }
}
