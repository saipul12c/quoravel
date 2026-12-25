import { describe, expect, it, vi } from 'vitest';
import { Application } from '@quoravel/core';
import { HttpContext, compose } from '@quoravel/http';
import type { SessionData } from '@quoravel/contracts';
import {
  DatabaseSessionStore,
  MemorySessionStore,
  Session,
  SessionManager,
  sessionMiddleware,
} from './session.js';
import type { SessionQuery, SessionTableSource } from './session.js';

const newSession = (id = 's1'): Session =>
  new Session(id, { values: {}, createdAt: Date.now(), lastActivity: Date.now() });

describe('Session', () => {
  it('stores, reads, flashes and forgets values', () => {
    const session = newSession();
    session.set('user', 7);
    expect(session.get('user')).toBe(7);
    expect(session.get('missing', 'fallback')).toBe('fallback');
    expect(session.has('user')).toBe(true);

    session.flash('message', 'halo');
    expect(session.flashed('message')).toBe('halo');
    expect(session.flashed('message')).toBeUndefined();

    session.forget('user');
    expect(session.has('user')).toBe(false);
    expect(session.all()).not.toHaveProperty('user');
  });

  it('regenerates the id and can be destroyed', () => {
    const session = newSession('old');
    session.regenerate();
    expect(session.id).not.toBe('old');
    expect(session.takePreviousIds()).toEqual(['old']);

    session.destroy();
    expect(session.destroyed).toBe(true);
    expect(session.all()).toEqual({});
  });

  it('treats prototype-sensitive names as ordinary own session keys', () => {
    const session = newSession();
    session.set('__proto__', { polluted: true, auth_id: 99 });

    expect(session.get('auth_id')).toBeUndefined();
    expect(session.has('auth_id')).toBe(false);
    expect(session.get('__proto__')).toEqual({ polluted: true, auth_id: 99 });
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();

    session.flash('__proto__', 'safe flash');
    expect(session.flashed('__proto__')).toBe('safe flash');
  });
});

describe('MemorySessionStore', () => {
  it('expires entries by timestamp', () => {
    const store = new MemorySessionStore();
    const data: SessionData = { values: { a: 1 }, createdAt: 0, lastActivity: 0 };

    store.write('id', data, Date.now() + 1000);
    expect(store.read('id')).toEqual(data);

    store.write('expired', data, Date.now() - 1);
    expect(store.read('expired')).toBeNull();

    store.destroy('id');
    expect(store.read('id')).toBeNull();
  });

  it('expires entries exactly at the expiry timestamp in read and prune', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    try {
      const store = new MemorySessionStore();
      const data: SessionData = { values: { a: 1 }, createdAt: 0, lastActivity: 0 };
      store.write('read-boundary', data, 1_000);
      expect(store.read('read-boundary')).toBeNull();

      store.write('prune-boundary', data, 1_000);
      store.prune(1_000);
      expect(store.read('prune-boundary')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('SessionManager', () => {
  it('persists a session across requests via the cookie', async () => {
    const store = new MemorySessionStore();
    const manager = new SessionManager(store, { lifetimeSeconds: 60 });

    const session = await manager.start(new Request('http://localhost/'));
    session.set('user', 7);
    const cookie = await manager.commit(session);
    expect(cookie).toContain('quoravel_session=');

    const next = await manager.start(
      new Request('http://localhost/', { headers: { cookie: `quoravel_session=${session.id}` } }),
    );
    expect(next.get('user')).toBe(7);
  });

  it('rotates the id and destroys the previous stored session', async () => {
    const store = new MemorySessionStore();
    const manager = new SessionManager(store);
    const session = await manager.start(new Request('http://localhost/'));
    await manager.commit(session);

    const oldId = session.id;
    session.regenerate();
    await manager.commit(session);
    expect(store.read(oldId)).toBeNull();
  });

  it('preserves the previous session when replacement persistence fails', async () => {
    const backing = new MemorySessionStore();
    let failWrite = false;
    const failure = new Error('temporary write failure');
    const store = {
      read: (id: string) => backing.read(id),
      write: (id: string, data: SessionData, expiresAt: number) => {
        if (failWrite) throw failure;
        backing.write(id, data, expiresAt);
      },
      destroy: (id: string) => backing.destroy(id),
    };
    const manager = new SessionManager(store);
    const session = await manager.start(new Request('http://localhost/'));
    await manager.commit(session);

    const oldId = session.id;
    session.regenerate();
    failWrite = true;
    await expect(manager.commit(session)).rejects.toBe(failure);
    expect(backing.read(oldId)).not.toBeNull();
    expect(backing.read(session.id)).toBeNull();

    failWrite = false;
    await manager.commit(session);
    expect(backing.read(oldId)).toBeNull();
    expect(backing.read(session.id)).not.toBeNull();
  });

  it('retains old IDs for retry when deletion fails during rotation', async () => {
    const backing = new MemorySessionStore();
    let failDelete = true;
    const failure = new Error('temporary delete failure');
    const store = {
      read: (id: string) => backing.read(id),
      write: (id: string, data: SessionData, expiresAt: number) => backing.write(id, data, expiresAt),
      destroy: (id: string) => {
        if (failDelete) {
          failDelete = false;
          throw failure;
        }
        backing.destroy(id);
      },
    };
    const manager = new SessionManager(store);
    const session = await manager.start(new Request('http://localhost/'));
    await manager.commit(session);

    const oldId = session.id;
    session.regenerate();
    await expect(manager.commit(session)).rejects.toBe(failure);
    expect(backing.read(oldId)).not.toBeNull();

    await manager.commit(session);
    expect(backing.read(oldId)).toBeNull();
    expect(backing.read(session.id)).not.toBeNull();
  });

  it('rejects invalid session lifetime values', async () => {
    for (const lifetimeSeconds of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 31_536_001]) {
      const manager = new SessionManager(new MemorySessionStore(), { lifetimeSeconds });
      const session = await manager.start(new Request('http://localhost/'));
      await expect(manager.commit(session)).rejects.toThrow(/Masa hidup session/);
    }
  });

  it('uses the __Host- cookie prefix only when secure', () => {
    expect(new SessionManager(new MemorySessionStore()).cookieName()).toBe('quoravel_session');
    expect(new SessionManager(new MemorySessionStore(), { secure: true }).cookieName()).toBe(
      '__Host-quoravel_session',
    );
  });

  it('expires the cookie on destroy', async () => {
    const manager = new SessionManager(new MemorySessionStore());
    const session = newSession();
    session.destroy();
    const cookie = await manager.commit(session);
    expect(cookie).toContain('Max-Age=0');
  });

  it('preserves the original createdAt when committing', async () => {
    const store = new MemorySessionStore();
    const manager = new SessionManager(store);
    const session = new Session('s1', { values: {}, createdAt: 123, lastActivity: 0 });

    await manager.commit(session);
    expect(store.read('s1')?.createdAt).toBe(123);
  });

  it('attaches the session cookie through middleware', async () => {
    const manager = new SessionManager(new MemorySessionStore());
    const run = compose([sessionMiddleware(manager)], async (ctx) => {
      ctx.session!.set('hello', 'world');
      return ctx.json({ ok: true });
    });

    const response = await run(new HttpContext(new Request('http://localhost/'), new Application()));
    expect(response.headers.getSetCookie()[0]).toContain('quoravel_session=');
  });
});

// ---------------------------------------------------------------------------
// Database session store with an in-memory table source
// ---------------------------------------------------------------------------

class FakeQuery implements SessionQuery {
  constructor(
    private readonly rows: Map<string, Record<string, unknown>>,
    private readonly filter?: { column: string; value: unknown },
  ) {}

  where(column: string, value: unknown): SessionQuery {
    return new FakeQuery(this.rows, { column, value });
  }

  async first<T = Record<string, unknown>>(): Promise<T | null> {
    for (const row of this.rows.values()) {
      if (!this.filter || row[this.filter.column] === this.filter.value) return row as T;
    }
    return null;
  }

  async insert(values: Record<string, unknown>): Promise<unknown> {
    this.rows.set(String(values.id), values);
    return values;
  }

  async update(values: Record<string, unknown>): Promise<unknown> {
    if (!this.filter) throw new Error('update membutuhkan filter');
    for (const [id, row] of this.rows) {
      if (row[this.filter.column] === this.filter.value) this.rows.set(id, { ...row, ...values });
    }
    return values;
  }

  async delete(): Promise<number> {
    if (!this.filter) throw new Error('delete membutuhkan filter');
    let removed = 0;
    for (const [id, row] of [...this.rows]) {
      if (row[this.filter.column] === this.filter.value) {
        this.rows.delete(id);
        removed++;
      }
    }
    return removed;
  }
}

class FakeDb implements SessionTableSource {
  readonly rows = new Map<string, Record<string, unknown>>();
  table(): SessionQuery {
    return new FakeQuery(this.rows);
  }
}

describe('DatabaseSessionStore', () => {
  it('writes, reads, updates and destroys session rows', async () => {
    const db = new FakeDb();
    const store = new DatabaseSessionStore(db);
    const data: SessionData = { values: { user: 1 }, createdAt: 1, lastActivity: 2 };

    await store.write('abc', data, Date.now() + 5000);
    expect(await store.read('abc')).toEqual(data);
    // The database must not contain the bearer value used in the browser cookie.
    expect([...db.rows.keys()][0]).not.toBe('abc');
    expect([...db.rows.keys()][0]).toMatch(/^[a-f0-9]{64}$/);

    await store.write('abc', { ...data, values: { user: 2 } }, Date.now() + 5000);
    expect((await store.read('abc'))?.values).toEqual({ user: 2 });

    await store.destroy('abc');
    expect(await store.read('abc')).toBeNull();
  });

  it('drops expired rows on read', async () => {
    const db = new FakeDb();
    const store = new DatabaseSessionStore(db);
    await store.write('old', { values: {}, createdAt: 0, lastActivity: 0 }, Date.now() - 10);
    expect(await store.read('old')).toBeNull();
    expect(db.rows.size).toBe(0);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, 'not-a-timestamp'])(
    'rejects and removes rows with invalid expiry %s',
    async (expiresAt) => {
      const db = new FakeDb();
      const store = new DatabaseSessionStore(db);
      await store.write('invalid-expiry', { values: {}, createdAt: 1, lastActivity: 1 }, Date.now() + 5000);
      [...db.rows.values()][0]!.expires_at = expiresAt;
      expect(await store.read('invalid-expiry')).toBeNull();
      expect(db.rows.size).toBe(0);
    },
  );

  it.each([
    'not-json',
    'null',
    '[]',
    JSON.stringify({ values: [], createdAt: 1, lastActivity: 1 }),
    JSON.stringify({ values: {}, createdAt: Number.NaN, lastActivity: 1 }),
    JSON.stringify({ values: {}, createdAt: 1, lastActivity: 'invalid' }),
  ])('rejects and removes malformed persisted payloads', async (payload) => {
    const db = new FakeDb();
    const store = new DatabaseSessionStore(db);
    await store.write('malformed', { values: {}, createdAt: 1, lastActivity: 1 }, Date.now() + 5000);
    [...db.rows.values()][0]!.payload = payload;
    expect(await store.read('malformed')).toBeNull();
    expect(db.rows.size).toBe(0);
  });
});

describe('DatabaseSessionStore persistence failures', () => {
  const unavailable = new Error('database unavailable');

  const failingSource = (operation: 'read' | 'insert' | 'update' | 'delete'): SessionTableSource => ({
    table: () => {
      const query: SessionQuery = {
        where: () => query,
        first: async <_T>() => {
          if (operation === 'read') throw unavailable;
          return (operation === 'update' ? { id: 'stored' } : null) as _T | null;
        },
        insert: async () => {
          if (operation === 'insert') throw unavailable;
          return undefined;
        },
        update: async () => {
          if (operation === 'update') throw unavailable;
          return undefined;
        },
        delete: async () => {
          if (operation === 'delete') throw unavailable;
          return 0;
        },
      };
      return query;
    },
  });

  it.each([
    ['read', (store: DatabaseSessionStore) => store.read('session-id')],
    ['insert', (store: DatabaseSessionStore) => store.write('session-id', { values: {}, createdAt: 1, lastActivity: 1 }, Date.now() + 1000)],
    ['update', (store: DatabaseSessionStore) => store.write('session-id', { values: {}, createdAt: 1, lastActivity: 1 }, Date.now() + 1000)],
    ['delete', (store: DatabaseSessionStore) => store.destroy('session-id')],
  ] as const)('propagates database %s failures', async (operation, run) => {
    const store = new DatabaseSessionStore(failingSource(operation));
    await expect(run(store)).rejects.toBe(unavailable);
  });

  it('does not emit a session cookie when persistence fails in middleware', async () => {
    const manager = new SessionManager(new DatabaseSessionStore(failingSource('insert')));
    const response = new Response('ok');

    const run = compose([sessionMiddleware(manager)], async () => response);
    await expect(run(new HttpContext(new Request('http://localhost/'), new Application())))
      .rejects.toBe(unavailable);

    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('preserves the insert error when the follow-up race check also fails', async () => {
    const insertError = new Error('insert failed');
    const lookupError = new Error('race check failed');
    let firstCalls = 0;
    const source: SessionTableSource = {
      table: () => {
        const query: SessionQuery = {
          where: () => query,
          first: async <_T>() => {
            firstCalls++;
            if (firstCalls === 1) return null;
            throw lookupError;
          },
          insert: async () => { throw insertError; },
          update: async () => undefined,
          delete: async () => 0,
        };
        return query;
      },
    };

    await expect(new DatabaseSessionStore(source).write(
      'session-id',
      { values: {}, createdAt: 1, lastActivity: 1 },
      Date.now() + 1000,
    )).rejects.toBe(insertError);
  });
});

