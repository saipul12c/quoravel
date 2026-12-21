import type { Connection } from './connection.js';
import type { CompiledQuery, QueryState } from './grammar.js';

export type Row = Record<string, unknown>;

/**
 * Fluent, parameterized query builder. Identifiers are validated; values are
 * always bound as SQL parameters.
 */
export class QueryBuilder<TRow = Row> {
  constructor(
    private readonly connection: Connection,
    private readonly state: QueryState,
  ) {}

  private get grammar() {
    return this.connection.grammar;
  }

  private get driver() {
    return this.connection.driver;
  }

  clone(): QueryBuilder<TRow> {
    return new QueryBuilder<TRow>(this.connection, {
      ...this.state,
      columns: [...this.state.columns],
      wheres: [...this.state.wheres],
      orders: [...this.state.orders],
    });
  }

  select(...columns: string[]): this {
    this.state.columns = columns;
    return this;
  }

  where(column: string, value: unknown): this;
  where(column: string, operator: string, value: unknown): this;
  where(column: string, operatorOrValue: unknown, value?: unknown): this {
    return this.addWhere('and', column, operatorOrValue, value);
  }

  orWhere(column: string, value: unknown): this;
  orWhere(column: string, operator: string, value: unknown): this;
  orWhere(column: string, operatorOrValue: unknown, value?: unknown): this {
    return this.addWhere('or', column, operatorOrValue, value);
  }

  private addWhere(
    boolean: 'and' | 'or',
    column: string,
    operatorOrValue: unknown,
    value: unknown,
  ): this {
    if (value === undefined) {
      if (operatorOrValue === null) {
        this.state.wheres.push({ boolean, type: 'null', column });
      } else {
        this.state.wheres.push({ boolean, type: 'basic', column, operator: '=', value: operatorOrValue });
      }
      return this;
    }
    this.state.wheres.push({ boolean, type: 'basic', column, operator: String(operatorOrValue), value });
    return this;
  }

  whereIn(column: string, values: readonly unknown[]): this {
    this.state.wheres.push({ boolean: 'and', type: 'in', column, values });
    return this;
  }

  whereNull(column: string): this {
    this.state.wheres.push({ boolean: 'and', type: 'null', column });
    return this;
  }

  whereNotNull(column: string): this {
    this.state.wheres.push({ boolean: 'and', type: 'notNull', column });
    return this;
  }

  orderBy(column: string, direction: 'asc' | 'desc' = 'asc'): this {
    this.state.orders.push({ column, direction });
    return this;
  }

  limit(value: number): this {
    this.state.limit = value;
    return this;
  }

  offset(value: number): this {
    this.state.offset = value;
    return this;
  }

  toSql(): CompiledQuery {
    return this.grammar.compileSelect(this.state);
  }

  async get<T = TRow>(): Promise<T[]> {
    const { sql, params } = this.grammar.compileSelect(this.state);
    return this.driver.query<T>(sql, params);
  }

  async first<T = TRow>(): Promise<T | null> {
    // Klon agar `limit(1)` tidak bocor ke pemakaian builder berikutnya.
    const rows = await this.clone().limit(1).get<T>();
    return rows[0] ?? null;
  }

  async count(): Promise<number> {
    const { sql, params } = this.grammar.compileCount(this.state);
    const rows = await this.driver.query<{ aggregate: number | string | bigint }>(sql, params);
    return Number(rows[0]?.aggregate ?? 0);
  }

  async insert<TRow2 = TRow>(values: Row | Row[]): Promise<TRow2[]> {
    const { sql, params } = this.grammar.compileInsert(this.state.table, values);
    return this.driver.query<TRow2>(sql, params);
  }

  async insertGetId(values: Row): Promise<number | string | bigint | undefined> {
    const rows = await this.insert(values);
    return (rows[0] as Record<string, unknown> | undefined)?.id as
      | number
      | string
      | bigint
      | undefined;
  }

  async update<TRow2 = TRow>(values: Row): Promise<TRow2[]> {
    const { sql, params } = this.grammar.compileUpdate(this.state, values);
    return this.driver.query<TRow2>(sql, params);
  }

  async delete(): Promise<number> {
    const { sql, params } = this.grammar.compileDelete(this.state);
    return this.driver.execute(sql, params);
  }
}
