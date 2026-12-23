import { getApplicationEnvironment } from '@quoravel/core';
import type { MigrationContext } from '@quoravel/orm';

export async function up({ connection }: MigrationContext): Promise<void> {
  const id =
    connection.driver.dialect === 'postgres'
      ? 'serial primary key'
      : 'integer primary key autoincrement';

  await connection.statement(
    `create table if not exists "posts" ("id" ${id}, "title" text not null, "body" text not null default '', "published" integer not null default 1, "created_at" text not null)`,
  );

  if (getApplicationEnvironment() !== 'production') {
    await connection.table('posts').insert([
      {
        title: 'Selamat datang di Quoravel',
        body: 'Starter backend dengan API JSON, ORM, dan migrasi.',
        published: 1,
        created_at: new Date().toISOString(),
      },
      {
        title: 'Query builder berparameter',
        body: 'Seluruh nilai dinamis melewati parameter binding.',
        published: 1,
        created_at: new Date().toISOString(),
      },
    ]);
  }
}

export async function down({ connection }: MigrationContext): Promise<void> {
  await connection.statement('drop table if exists "posts"');
}
