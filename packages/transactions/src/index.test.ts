import { describe, expect, it } from 'vitest';
import { Transaction, TransactionManager, type TransactionDriver } from './index.js';

function createDriver(events: string[], failCommit = false): TransactionDriver {
  return {
    begin: async (options) => { events.push(`begin:${options?.isolation ?? 'default'}`); },
    commit: async () => {
      events.push('commit');
      if (failCommit) throw new Error('commit failed');
    },
    rollback: async () => { events.push('rollback'); },
    exec: async (sql) => { events.push(sql); },
  };
}

describe('Transaction', () => {
  it('manages savepoints and rejects invalid names or use after finish', async () => {
    const events: string[] = [];
    const transaction = new Transaction(createDriver(events));
    await transaction.exec('update posts set title = 1');
    const savepoint = await transaction.savepoint();
    expect(savepoint).toBe('sp_1');
    await transaction.savepoint('safe_name');
    await transaction.rollbackTo('sp_1');
    expect(transaction.savepointCount).toBe(1);
    await transaction.release('sp_1');
    expect(transaction.savepointCount).toBe(0);
    await expect(transaction.savepoint('bad-name; drop table users')).rejects.toThrow();
    transaction.finish();
    expect(transaction.active).toBe(false);
    await expect(transaction.exec('select 1')).rejects.toThrow('Transaksi sudah selesai');
    expect(events).toContain('rollback to savepoint sp_1');
  });
});

describe('TransactionManager', () => {
  it('commits successful work and forwards isolation options', async () => {
    const events: string[] = [];
    const manager = new TransactionManager(createDriver(events));
    await expect(manager.run(async (transaction) => {
      await transaction.exec('insert into posts values (1)');
      return 'done';
    }, { isolation: 'serializable' })).resolves.toBe('done');
    expect(events).toEqual(['begin:serializable', 'insert into posts values (1)', 'commit']);
  });

  it('rolls back and retries callback failures up to the configured attempts', async () => {
    const events: string[] = [];
    const manager = new TransactionManager(createDriver(events));
    let calls = 0;
    await expect(manager.run(async () => {
      calls += 1;
      if (calls === 1) throw new Error('transient');
      return 42;
    }, { attempts: 2 })).resolves.toBe(42);
    expect(calls).toBe(2);
    expect(events).toEqual(['begin:default', 'rollback', 'begin:default', 'commit']);
  });

  it('rejects invalid retry attempt counts before opening a transaction', async () => {
    const events: string[] = [];
    const manager = new TransactionManager(createDriver(events));
    for (const attempts of [0, -1, 1.5, Number.NaN]) {
      await expect(manager.run(async () => 'never', { attempts })).rejects.toThrow();
    }
    expect(events).toEqual([]);
  });
});
