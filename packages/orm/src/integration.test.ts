import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Connection } from './connection.js';
import { SqliteDriver } from './drivers/sqlite.js';
import { Migrator } from './migrations.js';

let connection: Connection;

beforeEach(async () => {
  connection = new Connection(await SqliteDriver.connect(':memory:'));
});

afterEach(async () => {
  if (connection) await connection.close();
});

describe('SQLite integration', () => {
  it('runs parameterized CRUD end-to-end', async () => {
    await connection.statement(
      'create table "users" ("id" integer primary key autoincrement, "name" text not null, "active" integer not null default 1)',
    );

    const inserted = await connection.table('users').insert([{ name: 'Ana' }, { name: 'Budi' }]);
    expect(inserted).toHaveLength(2);
    expect(inserted[0]!.id).toBe(1);

    const found = await connection.table('users').where('name', 'Ana').first();
    expect(found).toMatchObject({ name: 'Ana', active: 1 });

    await connection.table('users').where('id', 1).update({ active: 0 });
    expect(await connection.table('users').where('active', 0).count()).toBe(1);

    expect(await connection.table('users').where('id', 2).delete()).toBe(1);
    expect(await connection.table('users').count()).toBe(1);
  });

  it('rolls back failed transactions', async () => {
    await connection.statement(
      'create table "items" ("id" integer primary key autoincrement, "name" text not null unique)',
    );

    await expect(
      connection.transaction(async (tx) => {
        await tx.table('items').insert({ name: 'a' });
        await tx.table('items').insert({ name: 'a' });
      }),
    ).rejects.toThrow();

    expect(await connection.table('items').count()).toBe(0);
  });

  it('supports nested transactions with savepoints', async () => {
    await connection.statement('create table "log" ("id" integer primary key autoincrement, "msg" text not null)');

    await connection.transaction(async (tx) => {
      await tx.table('log').insert({ msg: 'luar' });
      await tx
        .transaction(async (inner) => {
          await inner.table('log').insert({ msg: 'dalam' });
        })
        .catch(() => undefined);
      await tx.table('log').insert({ msg: 'akhir' });
    });

    expect(await connection.table('log').count()).toBe(3);
  });

  it('binds values so SQL injection is inert', async () => {
    await connection.statement('create table "notes" ("id" integer primary key autoincrement, "body" text not null)');
    await connection.table('notes').insert({ body: "'; drop table notes; --" });
    expect(await connection.table('notes').count()).toBe(1);
    expect((await connection.table('notes').first<{ body: string }>())?.body).toBe(
      "'; drop table notes; --",
    );
  });

  it('returns empty result sets and null first()', async () => {
    await connection.statement('create table "empty" ("id" integer)');
    expect(await connection.table('empty').get()).toEqual([]);
    expect(await connection.table('empty').first()).toBeNull();
    expect(await connection.table('empty').count()).toBe(0);
  });
});

describe('Migrator integration', () => {
  it('runs and rolls back migrations with batch tracking', async () => {
    const directory = await mkdtemp(join(process.cwd(), 'node_modules', '.quoravel-migrations-'));

    try {
      await writeFile(
        join(directory, '001_create_things.mjs'),
        `export async function up({ connection }) {
  await connection.statement('create table "things" ("id" integer primary key autoincrement, "label" text not null)');
}
export async function down({ connection }) {
  await connection.statement('drop table if exists "things"');
}
`,
      );
      await writeFile(
        join(directory, '002_seed_things.mjs'),
        `export async function up({ connection }) {
  await connection.table('things').insert({ label: 'satu' });
}
export async function down({ connection }) {
  await connection.table('things').where('label', 'satu').delete();
}
`,
      );

      // Helpers and test files must never be imported as executable migrations.
      await writeFile(join(directory, 'security-regression.test.ts'), 'throw new Error("must not run");');
      await writeFile(join(directory, 'migration-helper.ts'), 'throw new Error("must not run");');

      const migrator = new Migrator(connection, { directory });

      const pendingNames = (await migrator.pending()).map((path) => path.split(/[\\/]/).pop());
      expect(pendingNames).toEqual(['001_create_things.mjs', '002_seed_things.mjs']);
      expect(await migrator.run()).toEqual(['001_create_things.mjs', '002_seed_things.mjs']);
      expect(await connection.table('things').count()).toBe(1);
      expect(await migrator.pending()).toEqual([]);

      const status = await migrator.status();
      expect(status.applied).toHaveLength(2);
      expect(status.applied[0]?.batch).toBe(1);

      expect(await migrator.rollback()).toEqual(['002_seed_things.mjs', '001_create_things.mjs']);
      const remaining = await connection.raw(
        `select name from sqlite_master where type = 'table' and name = 'things'`,
      );
      expect(remaining).toEqual([]);
      expect(await migrator.applied()).toEqual([]);
      expect(await migrator.rollback()).toEqual([]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('rolls a failed migration back atomically', async () => {
    const directory = await mkdtemp(join(process.cwd(), 'node_modules', '.quoravel-migrations-'));

    try {
      await writeFile(
        join(directory, '001_broken.mjs'),
        `export async function up({ connection }) {
  await connection.statement('create table "half" ("id" integer)');
  throw new Error('boom');
}
export async function down() {}
`,
      );

      const migrator = new Migrator(connection, { directory });
      await expect(migrator.run()).rejects.toThrow('boom');

      const tables = await connection.raw(
        `select name from sqlite_master where type = 'table' and name = 'half'`,
      );
      expect(tables).toEqual([]);
      expect(await migrator.applied()).toEqual([]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

