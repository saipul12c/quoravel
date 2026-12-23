import type { DatabaseDriver } from './types.js';

export interface WhereClause {
  boolean: 'and' | 'or';
  type: 'basic' | 'in' | 'null' | 'notNull';
  column: string;
  operator?: string;
  value?: unknown;
  values?: readonly unknown[];
}

export interface QueryState {
  table: string;
  columns: string[];
  wheres: WhereClause[];
  orders: Array<{ column: string; direction: 'asc' | 'desc' }>;
  limit?: number;
  offset?: number;
}

export interface CompiledQuery {
  sql: string;
  params: unknown[];
}

const ALLOWED_OPERATORS = new Set(['=', '!=', '<>', '<', '<=', '>', '>=', 'like', 'not like']);

/** Quotes and validates an SQL identifier (table or column), rejecting injection attempts. */
export function quoteIdentifier(identifier: string): string {
  if (identifier === '*') return '*';
  const parts = identifier.split('.');
  for (const part of parts) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(part)) {
      throw new Error(`Identifier SQL tidak valid: "${identifier}".`);
    }
  }
  return parts.map((part) => `"${part}"`).join('.');
}

function assertLimit(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} harus bilangan bulat >= 0.`);
  }
  return value;
}

function assertDirection(value: string): 'ASC' | 'DESC' {
  const normalized = value.toLowerCase();
  if (normalized !== 'asc' && normalized !== 'desc') {
    throw new Error(`Arah order tidak valid: "${value}". Gunakan "asc" atau "desc".`);
  }
  return normalized === 'asc' ? 'ASC' : 'DESC';
}

/**
 * Compiles query state to SQL with parameter placeholders. Every dynamic value
 * goes through parameter binding; identifiers are validated and quoted.
 */
export class Grammar {
  constructor(private readonly driver: Pick<DatabaseDriver, 'placeholder' | 'dialect'>) {}

  private push(params: unknown[], value: unknown): string {
    params.push(value);
    return this.driver.placeholder(params.length);
  }

  private compileWheres(wheres: readonly WhereClause[], params: unknown[]): string {
    let clause = '';

    wheres.forEach((where, index) => {
      const joiner = index === 0 ? '' : ` ${where.boolean} `;
      const column = quoteIdentifier(where.column);

      if (where.type === 'basic') {
        const operator = (where.operator ?? '=').toLowerCase();
        if (!ALLOWED_OPERATORS.has(operator)) {
          throw new Error(`Operator SQL tidak diizinkan: "${operator}".`);
        }
        clause += `${joiner}${column} ${operator.toUpperCase()} ${this.push(params, where.value)}`;
        return;
      }

      if (where.type === 'in') {
        const values = where.values ?? [];
        if (values.length === 0) {
          clause += `${joiner}1 = 0`;
        } else {
          const placeholders = values.map((value) => this.push(params, value)).join(', ');
          clause += `${joiner}${column} in (${placeholders})`;
        }
        return;
      }

      if (where.type === 'null') {
        clause += `${joiner}${column} is null`;
        return;
      }

      clause += `${joiner}${column} is not null`;
    });

    return clause;
  }

  compileSelect(state: QueryState): CompiledQuery {
    const params: unknown[] = [];
    const columns = state.columns.length > 0 ? state.columns.map(quoteIdentifier).join(', ') : '*';
    let sql = `select ${columns} from ${quoteIdentifier(state.table)}`;

    const where = this.compileWheres(state.wheres, params);
    if (where) sql += ` where ${where}`;

    if (state.orders.length > 0) {
      sql += ` order by ${state.orders
        .map((order) => `${quoteIdentifier(order.column)} ${assertDirection(order.direction)}`)
        .join(', ')}`;
    }
    if (state.limit !== undefined) {
      sql += ` limit ${assertLimit(state.limit, 'Limit')}`;
    } else if (state.offset !== undefined && this.driver.dialect === 'sqlite') {
      // SQLite menolak OFFSET tanpa LIMIT; LIMIT -1 berarti tanpa batas.
      sql += ' limit -1';
    }
    if (state.offset !== undefined) sql += ` offset ${assertLimit(state.offset, 'Offset')}`;

    return { sql, params };
  }

  compileCount(state: QueryState): CompiledQuery {
    const { limit: _limit, offset: _offset, ...rest } = state;
    void _limit;
    void _offset;
    const inner = this.compileSelect({ ...rest, columns: [], orders: [] });
    return {
      sql: `select count(*) as aggregate from (${inner.sql}) as "_q"`,
      params: inner.params,
    };
  }

  compileInsert(
    table: string,
    rows: Record<string, unknown> | Array<Record<string, unknown>>,
  ): CompiledQuery {
    const list = Array.isArray(rows) ? rows : [rows];
    const first = list[0];
    if (!first) throw new Error('Insert membutuhkan minimal satu baris.');

    const columns = Object.keys(first);
    if (columns.length === 0) throw new Error('Insert membutuhkan minimal satu kolom.');

    for (const row of list) {
      if (!columns.every((column) => Object.hasOwn(row, column))) {
        throw new Error('Seluruh baris insert harus memiliki kolom yang sama.');
      }
    }

    const params: unknown[] = [];
    const tuples = list.map(
      (row) => `(${columns.map((column) => this.push(params, row[column])).join(', ')})`,
    );

    return {
      sql: `insert into ${quoteIdentifier(table)} (${columns
        .map(quoteIdentifier)
        .join(', ')}) values ${tuples.join(', ')} returning *`,
      params,
    };
  }

  compileUpdate(state: QueryState, values: Record<string, unknown>): CompiledQuery {
    const columns = Object.keys(values);
    if (columns.length === 0) throw new Error('Update membutuhkan minimal satu kolom.');

    const params: unknown[] = [];
    const sets = columns.map(
      (column) => `${quoteIdentifier(column)} = ${this.push(params, values[column])}`,
    );

    let sql = `update ${quoteIdentifier(state.table)} set ${sets.join(', ')}`;
    const where = this.compileWheres(state.wheres, params);
    if (where) sql += ` where ${where}`;
    sql += ' returning *';

    return { sql, params };
  }

  compileDelete(state: QueryState): CompiledQuery {
    const params: unknown[] = [];
    let sql = `delete from ${quoteIdentifier(state.table)}`;
    const where = this.compileWheres(state.wheres, params);
    if (where) sql += ` where ${where}`;
    return { sql, params };
  }
}
