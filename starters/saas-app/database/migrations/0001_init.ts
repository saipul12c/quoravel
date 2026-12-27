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
    `create table if not exists "teams" ("id" ${id}, "name" text not null, "slug" text not null unique, "plan" text not null default 'free', "owner_id" integer not null, "created_at" text not null)`,
  );

  await connection.statement(
    'create table if not exists "team_members" ("team_id" integer not null, "user_id" integer not null, "role" text not null default \'member\', "joined_at" text not null, primary key ("team_id", "user_id"))',
  );

  await connection.statement(
    'create table if not exists "sessions" ("id" text primary key, "payload" text not null, "expires_at" bigint not null)',
  );

  if (getApplicationEnvironment() !== 'production') {
    const hasher = new PasswordHasher({ warnOnFallback: false });
    const now = new Date().toISOString();

    await connection.table('users').insert([
      {
        name: 'Owner Demo',
        email: 'owner@quoravel.dev',
        password: await hasher.hash('password'),
        role: 'member',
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

    await connection.table('teams').insert({
      name: 'Acme Studio',
      slug: 'acme-studio',
      plan: 'pro',
      owner_id: 1,
      created_at: now,
    });

    await connection.table('team_members').insert([
      { team_id: 1, user_id: 1, role: 'owner', joined_at: now },
      { team_id: 1, user_id: 2, role: 'member', joined_at: now },
    ]);
  } else {
    const environment = getApplicationEnvironment();
    const hasher = new PasswordHasher({ warnOnFallback: environment === 'production' });
    const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
    const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (!email || !password || password.length < 12 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
      throw new Error(
        'BOOTSTRAP_ADMIN_EMAIL dan BOOTSTRAP_ADMIN_PASSWORD (min. 12 karakter) wajib diisi dengan benar untuk migrasi production.',
      );
    }

    await connection.table('users').insert({
      name: process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Administrator',
      email,
      password: await hasher.hash(password),
      role: 'admin',
      created_at: new Date().toISOString(),
    });
  }
}

export async function down({ connection }: MigrationContext): Promise<void> {
  await connection.statement('drop table if exists "sessions"');
  await connection.statement('drop table if exists "team_members"');
  await connection.statement('drop table if exists "teams"');
  await connection.statement('drop table if exists "users"');
}
