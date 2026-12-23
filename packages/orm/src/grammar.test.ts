import { describe, expect, it } from 'vitest';
import { Grammar, quoteIdentifier } from './grammar.js';
import type { QueryState } from './grammar.js';

const base: QueryState = { table: 'users', columns: [], wheres: [], orders: [] };
const sqlite = new Grammar({ dialect: 'sqlite', placeholder: () => '?' });
const postgres = new Grammar({ dialect: 'postgres', placeholder: (index) => `$${index}` });

describe('quoteIdentifier', () => {
  it('quotes valid identifiers and schema paths', () => {
    expect(quoteIdentifier('users')).toBe('"users"');
    expect(quoteIdentifier('public.users')).toBe('"public"."users"');
    expect(quoteIdentifier('*')).toBe('*');
  });

  it('rejects injection attempts', () => {
    expect(() => quoteIdentifier('users; drop table users')).toThrow();
    expect(() => quoteIdentifier('users" --')).toThrow();
    expect(() => quoteIdentifier('')).toThrow();
  });
});

describe('Grammar', () => {
  it('compiles select with all clauses', () => {
    const { sql, params } = sqlite.compileSelect({
      ...base,
      columns: ['id', 'name'],
      wheres: [
        { boolean: 'and', type: 'basic', column: 'age', operator: '>=', value: 18 },
        { boolean: 'or', type: 'in', column: 'role', values: ['admin', 'staff'] },
        { boolean: 'and', type: 'null', column: 'deleted_at' },
        { boolean: 'and', type: 'notNull', column: 'email' },
      ],
      orders: [{ column: 'id', direction: 'desc' }],
      limit: 10,
      offset: 5,
    });

    expect(sql).toBe(
      'select "id", "name" from "users" where "age" >= ? or "role" in (?, ?) and "deleted_at" is null and "email" is not null order by "id" DESC limit 10 offset 5',
    );
    expect(params).toEqual([18, 'admin', 'staff']);
  });

  it('uses dialect placeholders', () => {
    const { sql, params } = postgres.compileSelect({
      ...base,
      wheres: [
        { boolean: 'and', type: 'basic', column: 'id', value: 1 },
        { boolean: 'and', type: 'basic', column: 'name', value: 'x' },
      ],
    });
    expect(sql).toBe('select * from "users" where "id" = $1 and "name" = $2');
    expect(params).toEqual([1, 'x']);
  });

  it('compiles empty IN to a false predicate', () => {
    const { sql } = sqlite.compileSelect({
      ...base,
      wheres: [{ boolean: 'and', type: 'in', column: 'id', values: [] }],
    });
    expect(sql).toContain('1 = 0');
  });

  it('rejects operators outside the allowlist', () => {
    expect(() =>
      sqlite.compileSelect({
        ...base,
        wheres: [{ boolean: 'and', type: 'basic', column: 'id', operator: '= 1 or 1', value: 1 }],
      }),
    ).toThrow(/Operator/);
  });

  it('rejects invalid limit values', () => {
    expect(() => sqlite.compileSelect({ ...base, limit: -1 })).toThrow(/Limit/);
    expect(() => sqlite.compileSelect({ ...base, offset: 1.5 })).toThrow(/Offset/);
  });

  it('rejects order directions outside asc/desc', () => {
    expect(() =>
      sqlite.compileSelect({
        ...base,
        orders: [{ column: 'id', direction: 'asc, (select 1)' as 'asc' }],
      }),
    ).toThrow(/Arah order/);
  });

  it('adds LIMIT -1 for offset-only selects on sqlite', () => {
    expect(sqlite.compileSelect({ ...base, offset: 10 }).sql).toBe(
      'select * from "users" limit -1 offset 10',
    );
    expect(postgres.compileSelect({ ...base, offset: 10 }).sql).toBe(
      'select * from "users" offset 10',
    );
  });

  it('compiles count as a wrapped select', () => {
    const { sql, params } = sqlite.compileCount({
      ...base,
      wheres: [{ boolean: 'and', type: 'basic', column: 'active', value: 1 }],
      orders: [{ column: 'id', direction: 'asc' }],
      limit: 3,
    });
    expect(sql).toBe(
      'select count(*) as aggregate from (select * from "users" where "active" = ?) as "_q"',
    );
    expect(params).toEqual([1]);
  });

  it('compiles insert, update and delete', () => {
    const insert = sqlite.compileInsert('todos', { title: 'a', done: 0 });
    expect(insert.sql).toBe('insert into "todos" ("title", "done") values (?, ?) returning *');
    expect(insert.params).toEqual(['a', 0]);

    const multi = sqlite.compileInsert('todos', [
      { title: 'a', done: 0 },
      { title: 'b', done: 1 },
    ]);
    expect(multi.sql).toContain('values (?, ?), (?, ?)');
    expect(multi.params).toEqual(['a', 0, 'b', 1]);

    const update = sqlite.compileUpdate(
      { ...base, wheres: [{ boolean: 'and', type: 'basic', column: 'id', value: 1 }] },
      { name: 'x' },
    );
    expect(update.sql).toBe('update "users" set "name" = ? where "id" = ? returning *');
    expect(update.params).toEqual(['x', 1]);

    const remove = sqlite.compileDelete({
      ...base,
      wheres: [{ boolean: 'and', type: 'basic', column: 'id', value: 1 }],
    });
    expect(remove.sql).toBe('delete from "users" where "id" = ?');
    expect(remove.params).toEqual([1]);
  });

  it('rejects inherited columns in multi-row inserts', () => {
    const inherited = Object.assign(Object.create({ title: 'inherited' }) as Record<string, unknown>, { done: 0 });
    expect(() => sqlite.compileInsert('todos', [{ title: 'first', done: 0 }, inherited])).toThrow(/kolom yang sama/);
  });

  it('rejects empty inserts and mismatched rows', () => {
    expect(() => sqlite.compileInsert('t', {})).toThrow(/kolom/);
    expect(() => sqlite.compileInsert('t', [{ a: 1 }, { b: 2 }])).toThrow(/kolom yang sama/);
  });
});
