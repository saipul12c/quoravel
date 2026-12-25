import { describe, expect, it } from 'vitest';
import { SqliteDriver } from './sqlite.js';

class FakeSqliteDatabase {
  readonly events: string[] = [];

  prepare(sql: string) {
    return {
      all: () => {
        this.events.push(`query:${sql}`);
        return [];
      },
      run: () => {
        this.events.push(`execute:${sql}`);
        return { changes: 0, lastInsertRowid: 0 };
      },
    };
  }

  exec(sql: string): void {
    this.events.push(sql);
  }

  close(): void {
    this.events.push('close');
  }
}

async function waitForEvent(events: string[], expected: string): Promise<void> {
  for (let attempt = 0; attempt < 20 && !events.includes(expected); attempt++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  if (!events.includes(expected)) throw new Error(`Event tidak muncul: ${expected}`);
}

describe('SqliteDriver transaction isolation', () => {
  it('holds unrelated queries until an async transaction commits', async () => {
    const database = new FakeSqliteDatabase();
    const driver = new SqliteDriver(database as never);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const transaction = driver.transaction(async (tx) => {
      database.events.push('transaction:start');
      await gate;
      await tx.query('select inside');
      database.events.push('transaction:end');
    });

    await waitForEvent(database.events, 'transaction:start');
    const outsideQuery = driver.query('select outside');
    await Promise.resolve();

    expect(database.events).not.toContain('query:select outside');
    release();
    await Promise.all([transaction, outsideQuery]);

    expect(database.events.indexOf('COMMIT')).toBeLessThan(
      database.events.indexOf('query:select outside'),
    );
    expect(database.events).toContain('query:select inside');
  });

  it('rejects concurrent nested savepoints instead of corrupting their order', async () => {
    const database = new FakeSqliteDatabase();
    const driver = new SqliteDriver(database as never);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const transaction = driver.transaction(async (tx) => {
      const firstNested = tx.transaction(async () => {
        await gate;
      });
      await expect(tx.transaction(async () => undefined)).rejects.toThrow(/berurutan/);
      release();
      await firstNested;
    });

    await transaction;
    expect(database.events.filter((event) => event.startsWith('SAVEPOINT'))).toHaveLength(1);
    expect(database.events.filter((event) => event.startsWith('RELEASE q_sp_'))).toHaveLength(1);
  });
});


describe('SqliteDriver migration lock and rollback', () => {
  it('rolls back the migration transaction when the callback fails', async () => {
    const database = new FakeSqliteDatabase();
    const driver = new SqliteDriver(database as never, 'sqlite-rollback-test');

    await expect(driver.withMigrationLock(async () => {
      await driver.execute('insert into migrations values (1)');
      throw new Error('migration callback failed');
    })).rejects.toThrow('migration callback failed');

    expect(database.events).toContain('BEGIN IMMEDIATE');
    expect(database.events).toContain('ROLLBACK');
    expect(database.events).not.toContain('COMMIT');
  });

  it('serializes migrations from separate drivers sharing one database lock key', async () => {
    const database = new FakeSqliteDatabase();
    const first = new SqliteDriver(database as never, 'sqlite-shared-file-test');
    const second = new SqliteDriver(database as never, 'sqlite-shared-file-test');
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });

    const firstMigration = first.withMigrationLock(async () => {
      database.events.push('first:start');
      await gate;
      database.events.push('first:end');
    });
    await waitForEvent(database.events, 'first:start');

    const secondMigration = second.withMigrationLock(async () => {
      database.events.push('second:start');
    });
    await Promise.resolve();
    expect(database.events).not.toContain('second:start');

    release();
    await Promise.all([firstMigration, secondMigration]);

    expect(database.events.indexOf('COMMIT')).toBeLessThan(database.events.indexOf('second:start'));
    expect(database.events.indexOf('first:end')).toBeLessThan(database.events.indexOf('second:start'));
    expect(database.events.filter((event) => event === 'BEGIN IMMEDIATE')).toHaveLength(2);
    expect(database.events.filter((event) => event === 'COMMIT')).toHaveLength(2);
  });

  it('rolls back a failed nested savepoint without aborting the outer transaction', async () => {
    const database = new FakeSqliteDatabase();
    const driver = new SqliteDriver(database as never);

    await driver.transaction(async (tx) => {
      await expect(tx.transaction(async () => {
        throw new Error('nested migration failed');
      })).rejects.toThrow('nested migration failed');
      await tx.query('select outer transaction remains active');
    });

    expect(database.events).toContain('ROLLBACK TO q_sp_1');
    expect(database.events).toContain('RELEASE q_sp_1');
    expect(database.events).toContain('query:select outer transaction remains active');
    expect(database.events).toContain('COMMIT');
  });
});
