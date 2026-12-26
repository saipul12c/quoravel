import { describe, expect, it } from 'vitest';
import { PostgresDriver } from './postgres.js';

function createPool(query: (sql: string) => Promise<void> = async () => undefined) {
  const statements: string[] = [];
  let releasedWith: Error | undefined;
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      await query(sql);
      return { rows: [], rowCount: 0 };
    },
    release: (error?: Error) => {
      releasedWith = error;
      statements.push('RELEASE_CLIENT');
    },
  };
  const pool = {
    query: async (sql: string) => {
      statements.push(`POOL:${sql}`);
      return { rows: [], rowCount: 0 };
    },
    connect: async () => client,
    end: async () => { statements.push('POOL_END'); },
  };
  return {
    pool,
    statements,
    releasedWith: () => releasedWith,
  };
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

  it('rolls back instead of committing when a query error is swallowed by the callback', async () => {
    const queryError = new Error('statement failed');
    const { pool, statements } = createPool(async (sql) => {
      if (sql === 'select broken') throw queryError;
    });
    const driver = new PostgresDriver(pool);

    await expect(driver.transaction(async (transaction) => {
      await expect(transaction.query('select broken')).rejects.toBe(queryError);
      return 'callback swallowed query error';
    })).rejects.toThrow('Transaksi PostgreSQL tidak dapat dilanjutkan');

    expect(statements).toContain('ROLLBACK');
    expect(statements).not.toContain('COMMIT');
  });

  it('recovers the outer transaction after a failed query is rolled back to a nested savepoint', async () => {
    const queryError = new Error('nested statement failed');
    const { pool, statements } = createPool(async (sql) => {
      if (sql === 'select broken') throw queryError;
    });
    const driver = new PostgresDriver(pool);

    await driver.transaction(async (transaction) => {
      await expect(transaction.transaction(async (nested) => {
        await expect(nested.query('select broken')).rejects.toBe(queryError);
      })).rejects.toThrow('Transaksi PostgreSQL tidak dapat dilanjutkan');
      await transaction.query('select healthy');
    });

    expect(statements).toContain('ROLLBACK TO SAVEPOINT q_sp_1');
    expect(statements).toContain('select healthy');
    expect(statements).toContain('COMMIT');
  });

  it('rolls back and releases a failed nested savepoint before continuing', async () => {
    const { pool, statements } = createPool();
    const driver = new PostgresDriver(pool);

    await driver.transaction(async (transaction) => {
      await expect(transaction.transaction(async () => {
        throw new Error('nested failure');
      })).rejects.toThrow('nested failure');
      await transaction.query('select 2');
    });

    expect(statements).toContain('ROLLBACK TO SAVEPOINT q_sp_1');
    expect(statements).toContain('RELEASE SAVEPOINT q_sp_1');
    expect(statements.indexOf('ROLLBACK TO SAVEPOINT q_sp_1'))
      .toBeLessThan(statements.indexOf('RELEASE SAVEPOINT q_sp_1'));
    expect(statements).toContain('COMMIT');
    expect(statements).not.toContain('ROLLBACK');
    expect(statements).toContain('select 2');
  });


  it('discards a client when COMMIT fails even if rollback succeeds', async () => {
    const commitError = new Error('connection lost during commit');
    const { pool, statements, releasedWith } = createPool(async (sql) => {
      if (sql === 'COMMIT') throw commitError;
    });
    const driver = new PostgresDriver(pool);

    await expect(driver.transaction(async () => 'work done')).rejects.toBe(commitError);

    expect(statements).toContain('ROLLBACK');
    expect(statements).toContain('RELEASE_CLIENT');
    expect(releasedWith()).toBe(commitError);
  });

  it('preserves the original transaction error and discards a client when rollback fails', async () => {
    const rollbackError = new Error('rollback failed');
    const originalError = new Error('work failed');
    const { pool, releasedWith } = createPool(async (sql) => {
      if (sql === 'ROLLBACK') throw rollbackError;
    });
    const driver = new PostgresDriver(pool);

    await expect(driver.transaction(async () => { throw originalError; })).rejects.toBe(originalError);
    expect(releasedWith()).toBe(rollbackError);
  });

  it('rolls back and preserves callback errors inside an advisory lock', async () => {
    const { pool, statements, releasedWith } = createPool();
    const driver = new PostgresDriver(pool);
    const originalError = new Error('migration failed');

    await expect(driver.withAdvisoryLock(727001, async () => {
      throw originalError;
    })).rejects.toBe(originalError);

    expect(statements).toEqual([
      'BEGIN',
      'select pg_advisory_xact_lock($1)',
      'ROLLBACK',
      'RELEASE_CLIENT',
    ]);
    expect(releasedWith()).toBeUndefined();
  });

  it('discards a client when advisory lock setup and rollback fail', async () => {
    const lockError = new Error('lock failed');
    const rollbackError = new Error('rollback failed');
    const { pool, releasedWith } = createPool(async (sql) => {
      if (sql.includes('pg_advisory_xact_lock')) throw lockError;
      if (sql === 'ROLLBACK') throw rollbackError;
    });
    const driver = new PostgresDriver(pool);

    await expect(driver.withAdvisoryLock(727001, async () => 'done')).rejects.toBe(lockError);
    expect(releasedWith()).toBe(rollbackError);
  });

  it('runs advisory-locked work on the lock-owning client', async () => {
    const { pool, statements } = createPool();
    const driver = new PostgresDriver(pool);

    await expect(driver.withAdvisoryLock(727001, async (locked) => {
      await locked.query('select migration_work');
      return 'done';
    })).resolves.toBe('done');

    expect(statements).toEqual([
      'BEGIN',
      'select pg_advisory_xact_lock($1)',
      'select migration_work',
      'COMMIT',
      'RELEASE_CLIENT',
    ]);
  });

  it('does not commit an advisory-locked transaction after a swallowed savepoint rollback failure', async () => {
    const rollbackError = new Error('savepoint rollback failed');
    const { pool, statements, releasedWith } = createPool(async (sql) => {
      if (sql === 'ROLLBACK TO SAVEPOINT q_sp_1') throw rollbackError;
    });
    const driver = new PostgresDriver(pool);

    await expect(driver.withAdvisoryLock(727001, async (locked) => {
      await expect(locked.transaction(async () => {
        throw new Error('nested work failed');
      })).rejects.toThrow('nested work failed');
      return 'callback swallowed nested failure';
    })).rejects.toThrow('Transaksi PostgreSQL tidak dapat dilanjutkan');

    expect(statements).toContain('ROLLBACK');
    expect(statements).not.toContain('COMMIT');
    expect(releasedWith()).toBeUndefined();
  });
});
