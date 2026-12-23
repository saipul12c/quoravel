import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Connection } from '@quoravel/orm';
import { up as createUsers } from '../starters/default-app/database/migrations/0001_create_users.js';
import { up as createTodos } from '../starters/default-app/database/migrations/0002_create_todos.js';
import { down as rollbackSessionHashing, up as hashSessionIds } from '../starters/default-app/database/migrations/0004_hash_session_ids.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('starter production account migration', () => {
  it('does not seed demo Todo records in production', async () => {
    vi.stubEnv('APP_ENV', 'production');
    const inserted: unknown[] = [];
    const connection = {
      driver: { dialect: 'sqlite' },
      statement: async () => 0,
      table: () => ({
        insert: async (values: unknown) => inserted.push(values),
      }),
    } as unknown as Connection;

    await createTodos({ connection });
    expect(inserted).toEqual([]);
  });

  it('does not create a public demo account in production without bootstrap secrets', async () => {
    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('BOOTSTRAP_ADMIN_EMAIL', '');
    vi.stubEnv('BOOTSTRAP_ADMIN_PASSWORD', '');

    const inserted: Record<string, unknown>[] = [];
    const connection = {
      driver: { dialect: 'sqlite' },
      statement: async () => 0,
      table: () => ({
        insert: async (values: Record<string, unknown>) => inserted.push(values),
      }),
    } as unknown as Connection;

    await createUsers({ connection });
    expect(inserted).toEqual([]);
  });
});

describe('database session ID migration', () => {
  it('replaces raw session IDs with SHA-256 digests', async () => {
    const rows = [{ id: 'browser-bearer-session-id' }];
    const connection = {
      table: () => ({
        select: () => ({ get: async () => rows }),
        where: (_column: string, value: string) => ({
          update: async (values: { id: string }) => {
            const row = rows.find((item) => item.id === value);
            if (row) row.id = values.id;
            return [];
          },
        }),
      }),
    } as unknown as Connection;

    await hashSessionIds({ connection });
    expect(rows[0]?.id).toBe(
      createHash('sha256').update('browser-bearer-session-id', 'utf8').digest('hex'),
    );
  });

  it('refuses an unsafe rollback that cannot restore original bearer IDs', async () => {
    await expect(rollbackSessionHashing()).rejects.toThrow(/tidak dapat di-rollback/);
  });
});
