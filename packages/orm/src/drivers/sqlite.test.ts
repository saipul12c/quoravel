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
    expect(database.events.filter((event) => event.startsWith('RELEASE SAVEPOINT'))).toHaveLength(1);
  });
});
