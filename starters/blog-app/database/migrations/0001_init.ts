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
    `create table if not exists "posts" ("id" ${id}, "author_id" integer not null, "title" text not null, "slug" text not null unique, "excerpt" text not null default '', "body" text not null, "published" integer not null default 1, "created_at" text not null, "updated_at" text not null)`,
  );

  await connection.statement(
    'create table if not exists "sessions" ("id" text primary key, "payload" text not null, "expires_at" bigint not null)',
  );

  if (getApplicationEnvironment() !== 'production') {
    const hasher = new PasswordHasher({ warnOnFallback: false });
    const now = new Date().toISOString();

    await connection.table('users').insert([
      {
        name: 'Admin Blog',
        email: 'admin@quoravel.dev',
        password: await hasher.hash('password'),
        role: 'admin',
        created_at: now,
      },
      {
        name: 'Author Demo',
        email: 'author@quoravel.dev',
        password: await hasher.hash('password'),
        role: 'member',
        created_at: now,
      },
      {
        name: 'Other Author Demo',
        email: 'other-author@quoravel.dev',
        password: await hasher.hash('password'),
        role: 'member',
        created_at: now,
      },
    ]);

    await connection.table('posts').insert([
      {
        author_id: 1,
        title: 'Selamat datang di Quoravel Blog',
        slug: 'selamat-datang-di-quoravel-blog',
        excerpt: 'Starter blog full-stack dengan admin editor.',
        body: 'Halaman publik dirender di server, sedangkan editor admin dilindungi sesi dan CSRF.',
        published: 1,
        created_at: now,
        updated_at: now,
      },
      {
        author_id: 1,
        title: 'Menulis konten pertama',
        slug: 'menulis-konten-pertama',
        excerpt: 'Masuk sebagai admin lalu buat post baru.',
        body: 'Gunakan /login dengan admin@quoravel.dev / password (development).',
        published: 1,
        created_at: now,
        updated_at: now,
      },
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
  await connection.statement('drop table if exists "posts"');
  await connection.statement('drop table if exists "users"');
}
