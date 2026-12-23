import { describe, expect, it } from 'vitest';
import { ConnectionPool } from './index.js';

describe('ConnectionPool', () => {
  it('reserves max capacity while resources are being created', async () => {
    let calls = 0;
    let finishCreate!: (resource: { id: number }) => void;
    const pool = new ConnectionPool({
      max: 1,
      create: () => {
        calls += 1;
        return new Promise<{ id: number }>((resolve) => { finishCreate = resolve; });
      },
    });

    const first = pool.acquire();
    const second = pool.acquire();
    await Promise.resolve();
    expect(calls).toBe(1);

    const resource = { id: 1 };
    finishCreate(resource);
    expect(await first).toBe(resource);
    let secondResolved = false;
    const secondResult = second.then((value) => { secondResolved = true; return value; });
    await Promise.resolve();
    expect(secondResolved).toBe(false);

    pool.release(resource);
    expect(await secondResult).toBe(resource);
    expect(pool.stats().size).toBe(1);
  });

  it('wakes a waiting acquisition when resource creation fails', async () => {
    let calls = 0;
    const pool = new ConnectionPool({
      max: 1,
      create: () => {
        calls += 1;
        if (calls === 1) return Promise.reject(new Error('temporary create failure'));
        return { id: calls };
      },
    });

    const first = pool.acquire();
    const second = pool.acquire();
    await expect(first).rejects.toThrow('temporary create failure');
    expect(await second).toEqual({ id: 2 });
    expect(calls).toBe(2);
  });

  it('destroys a resource created after the pool has been drained', async () => {
    let finishCreate!: (resource: string) => void;
    const destroyed: string[] = [];
    const pool = new ConnectionPool({
      create: () => new Promise<string>((resolve) => { finishCreate = resolve; }),
      destroy: (resource) => { destroyed.push(resource); },
    });

    const pending = pool.acquire();
    await pool.drain();
    finishCreate('late-resource');

    await expect(pending).rejects.toThrow(/Pool ditutup/);
    expect(destroyed).toEqual(['late-resource']);
    expect(pool.stats().size).toBe(0);
  });

  it('validates pool bounds', () => {
    expect(() => new ConnectionPool({ max: 0, create: () => ({}) })).toThrow(/maksimum pool/);
    expect(() => new ConnectionPool({ max: 2, min: 3, create: () => ({}) })).toThrow(/minimum resource idle/);
  });
});
