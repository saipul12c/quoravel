import { describe, expect, it } from 'vitest';
import { TOKEN } from '@quoravel/contracts';
import { Application } from '@quoravel/core';
import { HttpContext, compose } from '@quoravel/http';
import type { Connection } from '@quoravel/orm';
import { Session } from '@quoravel/security';
import { requireUser } from '../starters/default-app/app/Support/auth.js';

function makeContext(method: string, user: { id: number; name: string; email: string; password: string } | null, authId?: number) {
  const app = new Application();
  const database = {
    table: () => ({
      where: () => ({
        first: async () => user,
      }),
    }),
  };
  app.instance(TOKEN.Database, database as unknown as Connection);

  const ctx = new HttpContext(new Request('http://localhost/', { method }), app);
  ctx.session = new Session('test-session', {
    values: authId === undefined ? {} : { auth_id: authId },
    createdAt: Date.now(),
    lastActivity: Date.now(),
  });
  return ctx;
}

describe('starter requireUser middleware', () => {
  const run = compose([requireUser], async () => new Response('ok'));

  it('redirects guests away from the dashboard', async () => {
    const response = await run(makeContext('GET', null));
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/login');
  });

  it('rejects guests from mutations', async () => {
    await expect(run(makeContext('POST', null))).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });
  });

  it('rejects stale session IDs whose user no longer exists', async () => {
    await expect(run(makeContext('POST', null, 404))).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });
  });

  it('allows a session linked to an existing user', async () => {
    const response = await run(
      makeContext('POST', {
        id: 7,
        name: 'Demo',
        email: 'demo@example.test',
        password: 'hashed',
      }, 7),
    );
    expect(await response.text()).toBe('ok');
  });
});
