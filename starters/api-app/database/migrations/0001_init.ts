import { createHash } from 'node:crypto';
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

  await connection.statement(
    `create table if not exists "api_tokens" ("id" ${id}, "name" text not null, "token_hash" text not null unique, "user_id" integer not null, "expires_at" text, "created_at" text not null)`,
  );

  if (getApplicationEnvironment() !== 'production') {
    const now = new Date().toISOString();

    await connection.table('posts').insert([
      {
        title: 'Selamat datang di API Quoravel',
        body: 'Contoh resource dengan pagination dan validasi.',
        published: 1,
        created_at: now,
      },
    ]);

    // Demo token "demo-token": hanya untuk development/test.
    await connection.table('api_tokens').insert({
      name: 'Demo token',
      token_hash: createHash('sha256').update('demo-token').digest('hex'),
      user_id: 1,
      created_at: now,
    });
  }
}

export async function down({ connection }: MigrationContext): Promise<void> {
  await connection.statement('drop table if exists "api_tokens"');
  await connection.statement('drop table if exists "posts"');
}
