import { describe, expect, it } from 'vitest';
import { Connection } from './connection.js';
import { Model } from './model.js';
import type { DatabaseDriver } from './types.js';
interface Call { sql: string; params: readonly unknown[]; }
class FakeDriver implements DatabaseDriver {
  readonly dialect = 'sqlite' as const;
  calls: Call[] = [];
  rows: Record<string, unknown>[] = [];
  changes = 0;
  placeholder(): string { return '?'; }
  async query<T = Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    this.calls.push({ sql, params }); return this.rows as T[];
  }
  async execute(sql: string, params: readonly unknown[] = []): Promise<number> {
    this.calls.push({ sql, params }); return this.changes;
  }
  async transaction<T>(fn: (driver: DatabaseDriver) => Promise<T>): Promise<T> { return fn(this); }
  async close(): Promise<void> { /* no-op */ }
}
function setup() { const driver = new FakeDriver(); return { driver, connection: new Connection(driver) }; }

describe('QueryBuilder', () => {
  it('builds chained where clauses with bound params', async () => {
    const { driver, connection } = setup();
    await connection.table('users').where('age', '>=', 18).orWhere('role', 'admin')
      .whereIn('id', [1, 2]).whereNull('deleted_at').orderBy('id', 'desc').limit(5).offset(10).get();
    expect(driver.calls[0]?.sql).toBe('select * from "users" where "age" >= ? or "role" = ? and "id" in (?, ?) and "deleted_at" is null order by "id" DESC limit 5 offset 10');
    expect(driver.calls[0]?.params).toEqual([18, 'admin', 1, 2]);
  });
  it('supports where(column, value) and null shorthand', async () => {
    const { driver, connection } = setup();
    await connection.table('users').where('id', 7).where('deleted_at', null).get();
    expect(driver.calls[0]?.sql).toBe('select * from "users" where "id" = ? and "deleted_at" is null');
    expect(driver.calls[0]?.params).toEqual([7]);
  });
  it('binds undefined when explicitly passed to the two-argument overload', async () => {
    const { driver, connection } = setup();
    await connection.table('users').where('optional', undefined).get();
    expect(driver.calls[0]?.sql).toBe('select * from "users" where "optional" = ?');
    expect(driver.calls[0]?.params).toEqual([undefined]);
  });
  it('preserves explicit undefined in the three-argument overloads', async () => {
    const { driver, connection } = setup();
    await connection.table('users').where('optional', '=', undefined).orWhere('other', '=', undefined).get();
    expect(driver.calls[0]?.sql).toBe('select * from "users" where "optional" = ? or "other" = ?');
    expect(driver.calls[0]?.params).toEqual([undefined, undefined]);
  });
  it('selects specific columns and adds limit for first()', async () => {
    const { driver, connection } = setup(); driver.rows = [{ id: 1 }];
    const row = await connection.table('users').select('id', 'name').first();
    expect(row).toEqual({ id: 1 });
    expect(driver.calls[0]?.sql).toBe('select "id", "name" from "users" limit 1');
  });
  it('does not leak the limit from first() into later queries', async () => {
    const { driver, connection } = setup(); driver.rows = [{ id: 1 }];
    const builder = connection.table('users'); await builder.first(); await builder.get();
    expect(driver.calls[1]?.sql).toBe('select * from "users"');
  });
  it('counts with a wrapped aggregate', async () => {
    const { driver, connection } = setup(); driver.rows = [{ aggregate: 3 }];
    expect(await connection.table('users').where('active', 1).count()).toBe(3);
    expect(driver.calls[0]?.sql).toContain('count(*) as aggregate');
  });
  it('inserts, updates and deletes', async () => {
    const { driver, connection } = setup(); driver.rows = [{ id: 1, title: 'a' }];
    await connection.table('todos').insert({ title: 'a', done: 0 });
    expect(driver.calls[0]?.sql).toBe('insert into "todos" ("title", "done") values (?, ?) returning *');
    await connection.table('todos').where('id', 1).update({ done: 1 });
    expect(driver.calls[1]?.sql).toBe('update "todos" set "done" = ? where "id" = ? returning *');
    driver.changes = 1;
    expect(await connection.table('todos').where('id', 1).delete()).toBe(1);
    expect(driver.calls[2]?.sql).toBe('delete from "todos" where "id" = ?');
  });
  it('clones without sharing state', () => {
    const { connection } = setup();
    const original = connection.table('users').where('id', 1);
    const cloned = original.clone().where('role', 'admin');
    expect(original.toSql().sql).toBe('select * from "users" where "id" = ?');
    expect(cloned.toSql().sql).toBe('select * from "users" where "id" = ? and "role" = ?');
  });
  it('rejects unsafe identifiers before execution', () => {
    const { connection } = setup();
    expect(() => connection.table('users; drop table users')).toThrow();
    expect(() => connection.table('users').orderBy('id; drop', 'asc').toSql()).toThrow();
  });
  it('runs transactions on the same driver', async () => {
    const { driver, connection } = setup();
    const result = await connection.transaction(async (tx) => { await tx.table('users').get(); return 'ok'; });
    expect(result).toBe('ok'); expect(driver.calls).toHaveLength(1);
  });
});
describe('Model', () => {
  class Todo extends Model { static override table = 'todos'; }
  it('queries through the shared connection', async () => {
    const { driver, connection } = setup(); driver.rows = [{ id: 1, title: 'a' }];
    Model.setConnection(connection);
    expect(await Todo.find(1)).toEqual({ id: 1, title: 'a' });
    expect(driver.calls[0]?.sql).toBe('select * from "todos" where "id" = ? limit 1');
    await Todo.create({ title: 'b', done: 0 });
    expect(driver.calls[1]?.sql).toContain('insert into "todos"');
    Model.setConnection(null);
    expect(() => Todo.query()).toThrow(/koneksi/);
  });
});
