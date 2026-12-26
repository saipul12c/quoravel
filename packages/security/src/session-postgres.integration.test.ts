import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Application } from '@quoravel/core';
import { Connection } from '@quoravel/orm';
import { HttpContext, compose } from '@quoravel/http';
import { DatabaseSessionStore, SessionManager, sessionMiddleware } from './session.js';

const databaseUrl = process.env.DB_URL;
const tableName = 'quoravel_security_sessions_integration';

describe.skipIf(!databaseUrl)('DatabaseSessionStore with PostgreSQL', () => {
  let connection: Connection | undefined;

  beforeAll(async () => {
    connection = await Connection.open({ driver: 'postgres', url: databaseUrl! });
    await connection.statement(`drop table if exists "${tableName}"`);
    await connection.statement(`
      create table "${tableName}" (
        "id" text primary key,
        "payload" text not null,
        "expires_at" bigint not null
      )
    `);
  });

  afterAll(async () => {
    if (!connection) return;
    try {
      await connection.statement(`drop table if exists "${tableName}"`);
    } finally {
      await connection.close();
    }
  });

  it('persists, updates, expires and destroys sessions through the PostgreSQL adapter', async () => {
    if (!connection) throw new Error('PostgreSQL test connection was not initialized');
    const store = new DatabaseSessionStore(connection, tableName);
    const original = { values: { user: 11 }, createdAt: 100, lastActivity: 200 };

    await store.write('postgres-session-id', original, Date.now() + 60_000);
    expect(await store.read('postgres-session-id')).toEqual(original);

    const updated = { ...original, values: { user: 12 } };
    await store.write('postgres-session-id', updated, Date.now() + 60_000);
    expect(await store.read('postgres-session-id')).toEqual(updated);

    await store.write('expired-postgres-session', original, Date.now() - 1);
    expect(await store.read('expired-postgres-session')).toBeNull();

    await store.destroy('postgres-session-id');
    expect(await store.read('postgres-session-id')).toBeNull();
  });

  it('does not emit a cookie when PostgreSQL persistence fails', async () => {
    if (!connection) throw new Error('PostgreSQL test connection was not initialized');
    const store = new DatabaseSessionStore(connection, tableName);
    const manager = new SessionManager(store);
    const response = new Response('ok');

    await connection.statement(`drop table "${tableName}"`);
    const run = compose([sessionMiddleware(manager)], async () => response);

    await expect(
      run(new HttpContext(new Request('http://localhost/'), new Application())),
    ).rejects.toBeTruthy();
    expect(response.headers.get('set-cookie')).toBeNull();
  });
});
