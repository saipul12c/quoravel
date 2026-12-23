import { getApplicationEnvironment } from '@quoravel/core';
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

  const environment = getApplicationEnvironment();

  if (environment === 'development' || environment === 'test') {
    const hasher = new PasswordHasher({ warnOnFallback: environment === 'production' });
    await connection.table('users').insert({
      name: 'Demo User',
      email: 'demo@quoravel.dev',
      password: await hasher.hash('password'),
      created_at: new Date().toISOString(),
    });
    return;
  }

  if (environment !== 'production') {
    throw new Error(`APP_ENV tidak didukung untuk migrasi: "${environment}".`);
  }

  // Production never receives a public, predictable demo credential.
  // An initial administrator is created only when explicit bootstrap secrets
  // are supplied to the first migration run.
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (email || password) {
    if (!email || email.length > 254 || !password || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('BOOTSTRAP_ADMIN_EMAIL dan BOOTSTRAP_ADMIN_PASSWORD harus diisi dengan benar.');
    }
    if (password.length < 12 || password.length > 1024) {
      throw new Error('BOOTSTRAP_ADMIN_PASSWORD harus 12-1024 karakter.');
    }

    const hasher = new PasswordHasher({ warnOnFallback: environment === 'production' });
    await connection.table('users').insert({
      name: process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Administrator',
      email,
      password: await hasher.hash(password),
      created_at: new Date().toISOString(),
    });
  }
}

export async function down({ connection }: MigrationContext): Promise<void> {
  await connection.statement('drop table if exists "users"');
}
