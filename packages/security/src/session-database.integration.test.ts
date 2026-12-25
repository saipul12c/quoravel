import { describe, expect, it, vi } from 'vitest';
import type { SessionData } from '@quoravel/contracts';
import { Connection, SqliteDriver } from '@quoravel/orm';
import { DatabaseSessionStore } from './session.js';

/**
 * Verifies the structurally-typed session table source against the real
 * @quoravel/orm Connection (ADR-010).
 */
describe('DatabaseSessionStore with @quoravel/orm', () => {
  it('persists sessions in a real SQLite database', async () => {
    const connection = new Connection(await SqliteDriver.connect(':memory:'));

    try {
      await connection.statement(
        'create table "sessions" ("id" text primary key, "payload" text not null, "expires_at" bigint not null)',
      );

      const store = new DatabaseSessionStore(connection);
      const data: SessionData = { values: { user: 1 }, createdAt: 1, lastActivity: 2 };

      await store.write('abc', data, Date.now() + 60_000);
      expect(await store.read('abc')).toEqual(data);

      await store.write('abc', { ...data, values: { user: 2 } }, Date.now() + 60_000);
      expect((await store.read('abc'))?.values).toEqual({ user: 2 });

      await store.destroy('abc');
      expect(await store.read('abc')).toBeNull();

      const clock = vi.spyOn(Date, 'now').mockReturnValue(10_000);
      try {
        await store.write('expired-at-boundary', data, 10_000);
        expect(await store.read('expired-at-boundary')).toBeNull();
      } finally {
        clock.mockRestore();
      }
    } finally {
      await connection.close();
    }
  });
});
