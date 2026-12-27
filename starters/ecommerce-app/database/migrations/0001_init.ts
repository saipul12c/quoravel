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

  await connection.statement(
    `create table if not exists "products" ("id" ${id}, "name" text not null, "slug" text not null unique, "description" text not null default '', "price" integer not null, "stock" integer not null default 0, "created_at" text not null)`,
  );

  await connection.statement(
    `create table if not exists "orders" ("id" ${id}, "user_id" integer not null, "status" text not null default 'pending', "total" integer not null, "created_at" text not null)`,
  );

  await connection.statement(
    `create table if not exists "order_items" ("id" ${id}, "order_id" integer not null, "product_id" integer not null, "name" text not null, "price" integer not null, "quantity" integer not null)`,
  );

  if (getApplicationEnvironment() !== 'production') {
    const hasher = new PasswordHasher({ warnOnFallback: false });
    const now = new Date().toISOString();

    await connection.table('users').insert([
      {
        name: 'Admin Toko',
        email: 'admin@quoravel.dev',
        password: await hasher.hash('password'),
        role: 'admin',
        created_at: now,
      },
      {
        name: 'Pembeli Demo',
        email: 'buyer@quoravel.dev',
        password: await hasher.hash('password'),
        role: 'member',
        created_at: now,
      },
    ]);

    await connection.table('products').insert([
      {
        name: 'Kaos Quoravel',
        slug: 'kaos-quoravel',
        description: 'Kaos katun dengan logo Quoravel.',
        price: 120_000,
        stock: 25,
        created_at: now,
      },
      {
        name: 'Mug Signals',
        slug: 'mug-signals',
        description: 'Mug keramik 320ml, tahan panas.',
        price: 85_000,
        stock: 40,
        created_at: now,
      },
      {
        name: 'Sticker Pack',
        slug: 'sticker-pack',
        description: 'Isi 10 stiker tahan air.',
        price: 35_000,
        stock: 100,
        created_at: now,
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
  await connection.statement('drop table if exists "order_items"');
  await connection.statement('drop table if exists "orders"');
  await connection.statement('drop table if exists "products"');
  await connection.statement('drop table if exists "sessions"');
  await connection.statement('drop table if exists "users"');
}
