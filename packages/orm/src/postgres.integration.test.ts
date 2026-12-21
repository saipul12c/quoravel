import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Connection } from './connection.js';
import { Migrator } from './migrations.js';

const url = process.env.DB_URL;

/**
 * Runs only when DB_URL points to a PostgreSQL server (CI service container
 * or local `docker compose up`). Verifies the driver, transactions and the
 * migrator advisory lock against a real database.
 */
describe.skipIf(!url)('PostgreSQL integration', () => {
  let connection: Connection | undefined;

  beforeAll(async () => {
    connection = await Connection.open({ driver: 'postgres', url: url! });
  });

  afterAll(async () => {
    await connection?.close();
  });

  it('runs CRUD, transactions and locked migrations', async () => {
    const db = connection!;
    const table = `quoravel_it_${Date.now()}`;

    await db.statement(
      `create table "${table}" ("id" serial primary key, "name" text not null unique)`,
    );

    try {
      const inserted = await db.table(table).insert([{ name: 'a' }, { name: 'b' }]);
      expect(inserted).toHaveLength(2);
      expect(await db.table(table).count()).toBe(2);

      await expect(
        db.transaction(async (tx) => {
          await tx.table(table).insert({ name: 'c' });
          throw new Error('rollback');
        }),
      ).rejects.toThrow('rollback');
      expect(await db.table(table).count()).toBe(2);

      await db.table(table).where('name', 'a').update({ name: 'z' });
      expect(await db.table(table).where('name', 'z').count()).toBe(1);
      expect(await db.table(table).where('id', 999_999).delete()).toBe(0);
    } finally {
      await db.statement(`drop table if exists "${table}"`);
    }

    const directory = await mkdtemp(join(process.cwd(), 'node_modules', '.quoravel-pg-migrations-'));
    try {
      await writeFile(
        join(directory, '001_create_pg_test.mjs'),
        `export async function up({ connection }) {
  await connection.statement('create table "pg_migrated" ("id" serial primary key)');
}
export async function down({ connection }) {
  await connection.statement('drop table if exists "pg_migrated"');
}
`,
      );

      const migrator = new Migrator(db, { directory });
      expect(await migrator.run()).toEqual(['001_create_pg_test.mjs']);
      expect(await migrator.pending()).toEqual([]);
      expect(await migrator.rollback()).toEqual(['001_create_pg_test.mjs']);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 60_000);
});
