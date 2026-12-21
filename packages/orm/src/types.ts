import type { SqlDialect, SqlDriverContract } from '@quoravel/contracts';

export interface DatabaseDriver extends SqlDriverContract {
  /** Dialect-specific placeholder for a 1-based parameter index. */
  placeholder(index: number): string;
}

export type DatabaseConfig =
  | { driver: 'sqlite'; database: string }
  | { driver: 'postgres'; url: string };

export interface QueryResult<TRow = Record<string, unknown>> {
  rows: TRow[];
}

export type Direction = 'asc' | 'desc';

export type Dialect = SqlDialect;
