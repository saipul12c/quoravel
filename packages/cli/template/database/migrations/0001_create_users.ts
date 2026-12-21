import type { MigrationContext } from '@quoravel/orm';
import { PasswordHasher } from '@quoravel/security';

export async function up({ connection }: MigrationContext): Promise<void> {
  const id =
    connection.driver.dialect === 'postgres'
      ? 'serial primary key'
      : 'integer primary key autoincrement';

  await connection.statement(
    `create table if not exists "users" ("id" ${id}, "name" text not null, "email" text not null unique, "password" text not null, "created_at" text not null)`,
  );

  const hasher = new PasswordHasher({ warnOnFallback: false });
  await connection.table('users').insert({
    name: 'Demo User',
    email: 'demo@quoravel.dev',
    password: await hasher.hash('password'),
    created_at: new Date().toISOString(),
  });
}

export async function down({ connection }: MigrationContext): Promise<void> {
  await connection.statement('drop table if exists "users"');
}
