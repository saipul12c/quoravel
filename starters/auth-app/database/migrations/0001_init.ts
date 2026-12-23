import type { MigrationContext } from '@quoravel/orm';

export async function up({ connection }: MigrationContext): Promise<void> {
  const id =
    connection.driver.dialect === 'postgres'
      ? 'serial primary key'
      : 'integer primary key autoincrement';

  await connection.statement(
    `create table if not exists "users" ("id" ${id}, "name" text not null, "email" text not null unique, "password" text not null, "role" text not null default 'member', "created_at" text not null)`,
  );

  await connection.statement(
    'create table if not exists "sessions" ("id" text primary key, "payload" text not null, "expires_at" bigint not null)',
  );
}

export async function down({ connection }: MigrationContext): Promise<void> {
  await connection.statement('drop table if exists "sessions"');
  await connection.statement('drop table if exists "users"');
}
