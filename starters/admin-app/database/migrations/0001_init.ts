import { getApplicationEnvironment } from '@quoravel/core';
import type { MigrationContext } from '@quoravel/orm';
import { PasswordHasher } from '@quoravel/security';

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

  const environment = getApplicationEnvironment();
  const hasher = new PasswordHasher({ warnOnFallback: environment === 'production' });
  const now = new Date().toISOString();

  if (environment === 'development' || environment === 'test') {
    await connection.table('users').insert([
      {
        name: 'Admin Demo',
        email: 'admin@quoravel.dev',
        password: await hasher.hash('password'),
        role: 'admin',
        created_at: now,
      },
      {
        name: 'Member Demo',
        email: 'member@quoravel.dev',
        password: await hasher.hash('password'),
        role: 'member',
        created_at: now,
      },
    ]);
    return;
  }

  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (email || password) {
    if (!email || !password || password.length < 12 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('BOOTSTRAP_ADMIN_EMAIL dan BOOTSTRAP_ADMIN_PASSWORD (min. 12 karakter) harus diisi dengan benar.');
    }
    await connection.table('users').insert({
      name: process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Administrator',
      email,
      password: await hasher.hash(password),
      role: 'admin',
      created_at: now,
    });
  }
}

export async function down({ connection }: MigrationContext): Promise<void> {
  await connection.statement('drop table if exists "sessions"');
  await connection.statement('drop table if exists "users"');
}
