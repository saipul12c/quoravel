import { afterEach, describe, expect, it } from 'vitest';
import { Connection } from './connection.js';
import type { DatabaseDriver } from './types.js';
import { Model } from './model.js';

class FakeDriver implements DatabaseDriver {
  readonly dialect = 'sqlite' as const;
  readonly calls: string[] = [];
  placeholder(): string { return '?'; }
  async query<T>(sql: string): Promise<T[]> {
    this.calls.push(sql);
    return [];
  }
  async execute(sql: string): Promise<number> {
    this.calls.push(sql);
    return 0;
  }
  async transaction<T>(fn: (driver: DatabaseDriver) => Promise<T>): Promise<T> {
    return fn(this);
  }
  async close(): Promise<void> {}
}

class User extends Model { static override table = 'users'; }
class AuditLog extends Model { static override table = 'audit_logs'; }

afterEach(() => {
  User.setConnection(null);
  AuditLog.setConnection(null);
  Model.setConnection(null);
});

describe('Model connection isolation', () => {
  it('keeps connections isolated per model class', async () => {
    const usersDriver = new FakeDriver();
    const auditDriver = new FakeDriver();
    User.setConnection(new Connection(usersDriver));
    AuditLog.setConnection(new Connection(auditDriver));
    await User.all();
    await AuditLog.all();
    expect(usersDriver.calls[0]).toContain('"users"');
    expect(auditDriver.calls[0]).toContain('"audit_logs"');
  });

  it('does not let a sibling model overwrite another model connection', async () => {
    const first = new FakeDriver();
    const second = new FakeDriver();
    User.setConnection(new Connection(first));
    AuditLog.setConnection(new Connection(second));
    await User.all();
    expect(first.calls).toHaveLength(1);
    expect(second.calls).toHaveLength(0);
  });

  it('retains the legacy base Model connection as a fallback', async () => {
    const driver = new FakeDriver();
    Model.setConnection(new Connection(driver));
    await User.all();
    expect(driver.calls[0]).toContain('"users"');
  });

  it('throws a useful error when a model has no connection', () => {
    class Unconfigured extends Model { static override table = 'unconfigured'; }
    expect(() => Unconfigured.getConnection()).toThrow(/Unconfigured\.setConnection/);
  });
});
