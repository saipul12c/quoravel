import { getApplicationEnvironment } from '@quoravel/core';
import type { MigrationContext } from '@quoravel/orm';

export async function up({ connection }: MigrationContext): Promise<void> {
  const id =
    connection.driver.dialect === 'postgres'
      ? 'serial primary key'
      : 'integer primary key autoincrement';

  await connection.statement(
    `create table if not exists "todos" ("id" ${id}, "title" text not null, "done" integer not null default 0, "created_at" text not null)`,
  );

  if (getApplicationEnvironment() !== 'production') {
    await connection.table('todos').insert([
      { title: 'Baca dokumentasi Quoravel', done: 0, created_at: new Date().toISOString() },
      { title: 'Jalankan quora dev', done: 1, created_at: new Date().toISOString() },
    ]);
  }
}

export async function down({ connection }: MigrationContext): Promise<void> {
  await connection.statement('drop table if exists "todos"');
}
