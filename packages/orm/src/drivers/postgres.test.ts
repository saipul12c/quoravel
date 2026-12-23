import { describe, expect, it } from 'vitest';
import { PostgresDriver } from './postgres.js';

function createPool() {
  const statements: string[] = [];
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      return { rows: [], rowCount: 0 };
    },
    release: () => { statements.push('RELEASE_CLIENT'); },
  };
  const pool = {
    query: async (sql: string) => {
      statements.push(sql);
      return { rows: [], rowCount: 0 };
    },
    connect: async () => client,
    end: async () => { statements.push('POOL_END'); },
  };
  return { pool, statements };
}

describe('PostgresDriver transactions', () => {
  it('uses savepoints for nested transactions instead of a second BEGIN', async () => {
    const { pool, statements } = createPool();
    const driver = new PostgresDriver(pool);

    await driver.transaction(async (transaction) => {
      await transaction.transaction(async (nested) => {
        await nested.query('select 1');
      });
    });

    expect(statements).toEqual([
      'BEGIN',
      'SAVEPOINT q_sp_1',
      'select 1',
      'RELEASE SAVEPOINT q_sp_1',
      'COMMIT',
      'RELEASE_CLIENT',
    ]);
  });

  it('rolls back only the nested savepoint when nested work fails', async () => {
    const { pool, statements } = createPool();
    const driver = new PostgresDriver(pool);

    await driver.transaction(async (transaction) => {
      await expect(transaction.transaction(async () => {
        throw new Error('nested failure');
      })).rejects.toThrow('nested failure');
      await transaction.query('select 2');
    });

    expect(statements).toContain('ROLLBACK TO SAVEPOINT q_sp_1');
    expect(statements).toContain('COMMIT');
    expect(statements).not.toContain('ROLLBACK');
    expect(statements).toContain('select 2');
  });
});
