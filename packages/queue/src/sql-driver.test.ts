import { describe, expect, it } from 'vitest';
import { SqlQueueDriver } from './sql-driver.js';
import type { SqlQueueSqlDriver } from './sql-driver.js';

class FakeSqlDriver implements SqlQueueSqlDriver {
  statements: Array<{ sql: string; params: readonly unknown[] }> = [];
  rows: Record<string, unknown>[] = [];
  deleteCount = 1;
  count = 0;
  constructor(readonly dialect: 'sqlite' | 'postgres') {}
  async execute(sql: string, params: readonly unknown[] = []): Promise<number> {
    this.statements.push({ sql, params });
    if (sql.startsWith('DELETE FROM') && sql.includes('job_id')) return this.deleteCount;
    if (sql.startsWith('INSERT INTO')) this.count++;
    if (sql.startsWith('DELETE FROM') && !sql.includes('job_id')) this.count = 0;
    return 1;
  }
  async query<T>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    this.statements.push({ sql, params });
    if (sql.includes('COUNT(*)')) return [{ count: this.count }] as T[];
    return this.rows as T[];
  }
  async transaction<T>(callback: (driver: SqlQueueSqlDriver) => Promise<T>): Promise<T> { return callback(this); }
}
const job = { id: 'job-1', name: 'mail.send', data: { to: 'a@example.com' }, attempts: 0, maxAttempts: 3, availableAt: 100 };

describe('SqlQueueDriver', () => {
  it.each(['sqlite', 'postgres'] as const)('creates schema and binds inserts for %s', async (dialect) => {
    const db = new FakeSqlDriver(dialect);
    const queue = new SqlQueueDriver(db);
    await queue.ensureSchema();
    await queue.push(job);
    expect(db.statements[0]?.sql).toContain('CREATE TABLE IF NOT EXISTS');
    const insert = db.statements.find((entry) => entry.sql.startsWith('INSERT INTO'));
    expect(insert?.params.slice(0, 6)).toEqual([job.id, job.name, JSON.stringify(job.data), 0, 3, 100]);
    expect(insert?.sql).toContain(dialect === 'postgres' ? '$1' : '?');
  });
  it('claims and deletes one due job transactionally with PostgreSQL row locking', async () => {
    const db = new FakeSqlDriver('postgres');
    db.rows = [{ job_id: job.id, job_name: job.name, data_json: JSON.stringify(job.data), attempts: 0, max_attempts: 3, available_at: 100 }];
    expect(await new SqlQueueDriver(db).pop()).toEqual(job);
    expect(db.statements.find(x => x.sql.startsWith('SELECT job_id'))?.sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(db.statements.some(x => x.sql.startsWith('DELETE FROM') && x.params[0] === job.id)).toBe(true);
  });
  it('does not return a job if a concurrent SQLite worker wins the delete', async () => {
    const db = new FakeSqlDriver('sqlite');
    db.rows = [{ job_id: job.id, job_name: job.name, data_json: JSON.stringify(job.data), attempts: 0, max_attempts: 3, available_at: 100 }];
    db.deleteCount = 0;
    expect(await new SqlQueueDriver(db).pop()).toBeUndefined();
    expect(db.statements.find(x => x.sql.startsWith('SELECT job_id'))?.sql).not.toContain('FOR UPDATE');
  });
  it('rejects unsafe identifiers and malformed stored payloads', async () => {
    const db = new FakeSqlDriver('sqlite');
    expect(() => new SqlQueueDriver(db, { tableName: 'jobs; DROP TABLE users' })).toThrow('identifier');
    db.rows = [{ job_id: job.id, job_name: job.name, data_json: '{bad', attempts: 0, max_attempts: 3, available_at: 100 }];
    await expect(new SqlQueueDriver(db).pop()).rejects.toThrow('JSON valid');
  });
  it('rejects invalid jobs and non-JSON payloads before writing', async () => {
    const db = new FakeSqlDriver('sqlite');
    const queue = new SqlQueueDriver(db);
    await expect(queue.push({ ...job, attempts: 3 })).rejects.toThrow('maxAttempts');
    await expect(queue.push({ ...job, data: undefined })).rejects.toThrow('JSON');
    expect(db.statements).toHaveLength(0);
  });
  it('reports size and clears pending rows', async () => {
    const db = new FakeSqlDriver('sqlite'); db.count = 4;
    const queue = new SqlQueueDriver(db);
    expect(await queue.size()).toBe(4);
    await queue.clear();
    expect(db.statements.at(-1)?.sql).toBe('DELETE FROM "quoravel_queue_jobs"');
  });
});
