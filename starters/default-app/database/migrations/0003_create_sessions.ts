import type { MigrationContext } from '@quoravel/orm';

export async function up({ connection }: MigrationContext): Promise<void> {
  await connection.statement(
    'create table if not exists "sessions" ("id" text primary key, "payload" text not null, "expires_at" bigint not null)',
  );
}

export async function down({ connection }: MigrationContext): Promise<void> {
  await connection.statement('drop table if exists "sessions"');
}
