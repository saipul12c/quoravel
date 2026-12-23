import { describe, expect, it } from 'vitest';
import { SeederRunner } from './index.js';

describe('SeederRunner', () => {
  it('runs seeders in deterministic order with truncate and only filters', async () => {
    const calls: string[] = [];
    const context = {
      env: 'test',
      insert: async (table: string) => { calls.push('insert:' + table); },
      truncate: async (table: string) => { calls.push('truncate:' + table); },
    };
    const runner = new SeederRunner(context).register(
      { name: 'users', tables: ['users'], run: async (ctx) => ctx.insert('users', []) },
      { name: 'posts', tables: ['posts'], run: async (ctx) => ctx.insert('posts', []) },
    );
    const results = await runner.run({ only: ['users'], truncate: true });
    expect(calls).toEqual(['truncate:users', 'insert:users']);
    expect(results.find((result) => result.name === 'posts')?.skipped).toBe(true);
    await expect(runner.run({ only: ['missing'] })).rejects.toThrow('tidak terdaftar');
  });
  it('rejects duplicate seeder names', () => {
    const runner = new SeederRunner({ env: 'test', insert: async () => {}, truncate: async () => {} });
    const seed = { name: 'same', run: async () => {} };
    runner.register(seed);
    expect(() => runner.register(seed)).toThrow();
  });
});
