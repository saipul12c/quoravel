import { describe, expect, it } from 'vitest';
import { Connection } from './connection.js';
import type { DatabaseDriver } from './types.js';

class FakeDriver implements DatabaseDriver {
  readonly dialect = 'sqlite' as const;
  closeCalls = 0;

  placeholder(index: number): string {
    return `?${index}`;
  }

  async query<T = Record<string, unknown>>(): Promise<T[]> {
    return [];
  }

  async execute(): Promise<number> {
    return 0;
  }

  async transaction<T>(fn: (driver: DatabaseDriver) => Promise<T>): Promise<T> {
    return fn(this);
  }

  async close(): Promise<void> {
    this.closeCalls++;
  }
}

describe('Connection transaction lifecycle', () => {
  it('does not close the owning driver when a borrowed transaction connection closes', async () => {
    const driver = new FakeDriver();
    const connection = new Connection(driver);

    await connection.transaction(async (transaction) => {
      await transaction.close();
      await transaction.transaction(async (nested) => {
        await nested.close();
      });
      await transaction.raw('select 1');
    });

    expect(driver.closeCalls).toBe(0);
    await connection.close();
    expect(driver.closeCalls).toBe(1);
  });
});
