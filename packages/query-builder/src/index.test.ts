import { describe, expect, it } from 'vitest';
import { createQueryBuilder } from './index.js';

describe('QueryBuilder PostgreSQL bindings', () => {
  it('uses one-based placeholders matching binding positions', () => {
    const query = createQueryBuilder('users', { dialect: 'postgres' })
      .where('id', '=', 7)
      .whereIn('role', ['admin', 'member'])
      .limit(10)
      .offset(20)
      .compile();

    expect(query.sql).toBe('select * from users where id = $1 and role in ($2, $3) limit $4 offset $5');
    expect(query.bindings).toEqual([7, 'admin', 'member', 10, 20]);
  });

  it('keeps SQLite placeholders positional', () => {
    const query = createQueryBuilder('users')
      .where('active', '=', true)
      .limit(5)
      .compile();
    expect(query.sql).toBe('select * from users where active = ? limit ?');
    expect(query.bindings).toEqual([true, 5]);
  });

  it('compiles an empty IN list to a false predicate without bindings', () => {
    const query = createQueryBuilder('users', { dialect: 'postgres' })
      .whereIn('id', [])
      .compile();
    expect(query.sql).toBe('select * from users where 1 = 0');
    expect(query.bindings).toEqual([]);
  });
});
