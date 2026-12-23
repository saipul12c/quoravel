/**
 * @quoravel/query-builder
 *
 * Query builder SQL kecil: identifier divalidasi, nilai selalu menjadi
 * parameter, dan dialect menentukan gaya placeholder (`?` atau `$n`).
 */

export type SqlDialect = 'mysql' | 'postgres' | 'sqlite';

export type WhereOperator = '=' | '!=' | '<>' | '>' | '>=' | '<' | '<=' | 'like' | 'not like';

export interface CompiledQuery {
  readonly sql: string;
  readonly bindings: readonly unknown[];
}

export interface QueryBuilderOptions {
  readonly table: string;
  readonly dialect?: SqlDialect;
}

type BooleanGroup = 'and' | 'or';

interface WhereCondition {
  readonly boolean: BooleanGroup;
  readonly kind: 'compare' | 'in' | 'null' | 'notNull';
  readonly column: string;
  readonly operator?: WhereOperator;
  readonly values?: readonly unknown[];
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;

const OPERATORS: readonly WhereOperator[] = [
  '=',
  '!=',
  '<>',
  '>',
  '>=',
  '<',
  '<=',
  'like',
  'not like',
];

function assertIdentifier(identifier: string): string {
  if (!IDENTIFIER.test(identifier)) {
    throw new Error(`Identifier SQL tidak valid: "${identifier}".`);
  }
  return identifier;
}

function assertNonNegativeInteger(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} harus bilangan bulat >= 0.`);
  }
  return value;
}

export class QueryBuilder {
  private readonly dialect: SqlDialect;
  private readonly table: string;
  private columns: readonly string[] = ['*'];
  private readonly conditions: WhereCondition[] = [];
  private readonly groups: string[] = [];
  private readonly orders: { column: string; direction: 'asc' | 'desc' }[] = [];
  private limitValue: number | null = null;
  private offsetValue: number | null = null;

  constructor(options: QueryBuilderOptions) {
    this.dialect = options.dialect ?? 'sqlite';
    this.table = assertIdentifier(options.table);
  }

  select(...columns: string[]): this {
    this.columns = columns.length > 0 ? columns.map(assertIdentifier) : ['*'];
    return this;
  }

  where(column: string, operator: WhereOperator, value: unknown): this {
    return this.addWhere('and', column, operator, value);
  }

  orWhere(column: string, operator: WhereOperator, value: unknown): this {
    return this.addWhere('or', column, operator, value);
  }

  whereIn(column: string, values: readonly unknown[]): this {
    this.conditions.push({
      boolean: 'and',
      kind: 'in',
      column: assertIdentifier(column),
      values: [...values],
    });
    return this;
  }

  whereNull(column: string): this {
    this.conditions.push({ boolean: 'and', kind: 'null', column: assertIdentifier(column) });
    return this;
  }

  whereNotNull(column: string): this {
    this.conditions.push({ boolean: 'and', kind: 'notNull', column: assertIdentifier(column) });
    return this;
  }

  groupBy(...columns: string[]): this {
    this.groups.push(...columns.map(assertIdentifier));
    return this;
  }

  orderBy(column: string, direction: 'asc' | 'desc' = 'asc'): this {
    this.orders.push({ column: assertIdentifier(column), direction });
    return this;
  }

  limit(value: number): this {
    this.limitValue = assertNonNegativeInteger(value, 'Limit');
    return this;
  }

  offset(value: number): this {
    this.offsetValue = assertNonNegativeInteger(value, 'Offset');
    return this;
  }

  /** Menghasilkan SQL final beserta daftar binding berurutan. */
  compile(): CompiledQuery {
    const bindings: unknown[] = [];
    const placeholder = (): string =>
      this.dialect === 'postgres' ? `$${bindings.length + 1}` : '?';

    const parts: string[] = [`select ${this.columns.join(', ')} from ${this.table}`];

    if (this.conditions.length > 0) {
      const clauses = this.conditions.map((condition, index) =>
        this.compileCondition(condition, index, bindings, placeholder),
      );
      parts.push(`where ${clauses.join(' ')}`);
    }
    if (this.groups.length > 0) parts.push(`group by ${this.groups.join(', ')}`);
    if (this.orders.length > 0) {
      const orders = this.orders.map((order) => `${order.column} ${order.direction}`);
      parts.push(`order by ${orders.join(', ')}`);
    }
    if (this.limitValue !== null) {
      bindings.push(this.limitValue);
      parts.push(`limit ${placeholder()}`);
    }
    if (this.offsetValue !== null) {
      bindings.push(this.offsetValue);
      parts.push(`offset ${placeholder()}`);
    }

    return { sql: parts.join(' '), bindings };
  }

  toSql(): string {
    return this.compile().sql;
  }

  private addWhere(
    boolean: BooleanGroup,
    column: string,
    operator: WhereOperator,
    value: unknown,
  ): this {
    if (!OPERATORS.includes(operator)) {
      throw new Error(`Operator SQL tidak didukung: "${operator}".`);
    }
    this.conditions.push({
      boolean,
      kind: 'compare',
      column: assertIdentifier(column),
      operator,
      values: [value],
    });
    return this;
  }

  private compileCondition(
    condition: WhereCondition,
    index: number,
    bindings: unknown[],
    placeholder: () => string,
  ): string {
    const prefix = index === 0 ? '' : `${condition.boolean} `;

    if (condition.kind === 'null') return `${prefix}${condition.column} is null`;
    if (condition.kind === 'notNull') return `${prefix}${condition.column} is not null`;
    if (condition.kind === 'in') {
      const values = condition.values ?? [];
      if (values.length === 0) return `${prefix}1 = 0`;
      const marks = values.map((value) => {
        bindings.push(value);
        return placeholder();
      });
      return `${prefix}${condition.column} in (${marks.join(', ')})`;
    }

    bindings.push(condition.values?.[0]);
    return `${prefix}${condition.column} ${condition.operator ?? '='} ${placeholder()}`;
  }
}

export function createQueryBuilder(
  table: string,
  options: Omit<QueryBuilderOptions, 'table'> = {},
): QueryBuilder {
  return new QueryBuilder({ table, ...options });
}
