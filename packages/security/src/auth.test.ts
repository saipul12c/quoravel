import { describe, expect, it } from 'vitest';
import { Application } from '@quoravel/core';
import { HttpContext, compose } from '@quoravel/http';
import { AuthManager, requireAuth } from './auth.js';
import { Session } from './session.js';

interface User {
  id: number;
  name: string;
}

const makeSession = (): Session =>
  new Session('s1', { values: {}, createdAt: 0, lastActivity: 0 });

const provider = {
  findById: (id: string | number): User | null =>
    Number(id) === 7 ? { id: 7, name: 'Demo' } : null,
};

describe('AuthManager', () => {
  it('logs in, resolves the user and logs out', async () => {
    const session = makeSession();
    const auth = new AuthManager<User>(session, provider);

    expect(auth.check()).toBe(false);
    expect(auth.guest()).toBe(true);

    await auth.login({ id: 7, name: 'Demo' });
    expect(auth.check()).toBe(true);
    expect(await auth.user()).toEqual({ id: 7, name: 'Demo' });
    expect(session.id).not.toBe('s1');

    await auth.logout();
    expect(auth.check()).toBe(false);
    expect(await auth.user()).toBeNull();
  });


  it('does not let a stale provider lookup overwrite a newer login', async () => {
    const session = makeSession();
    session.set('auth_id', 7);
    let resolveLookup!: (user: User | null) => void;
    const auth = new AuthManager<User>(session, {
      findById: () => new Promise((resolve) => { resolveLookup = resolve; }),
    });

    const pending = auth.user();
    const newerUser = { id: 8, name: 'New login' };
    await auth.login(newerUser);
    resolveLookup({ id: 7, name: 'Stale lookup' });

    await expect(pending).resolves.toEqual(newerUser);
    expect(await auth.user()).toEqual(newerUser);
  });

  it('does not restore an authenticated user when logout races a provider lookup', async () => {
    const session = makeSession();
    session.set('auth_id', 7);
    let resolveLookup!: (user: User | null) => void;
    const auth = new AuthManager<User>(session, {
      findById: () => new Promise((resolve) => { resolveLookup = resolve; }),
    });

    const pending = auth.user();
    await auth.logout();
    resolveLookup({ id: 7, name: 'Stale user' });

    await expect(pending).resolves.toBeNull();
    expect(auth.check()).toBe(false);
    expect(await auth.user()).toBeNull();
  });

  it('returns null when the provider has no matching user', async () => {
    const session = makeSession();
    session.set('auth_id', 999);
    const auth = new AuthManager<User>(session, provider);
    expect(await auth.user()).toBeNull();
  });

  it('supports getAuthId and rejects users without identity', async () => {
    const session = makeSession();
    const auth = new AuthManager<User>(session, provider);
    await auth.login({ getAuthId: () => 7 } as unknown as User);
    expect(session.get('auth_id')).toBe(7);

    const anonymous = new AuthManager<User>(session, provider);
    await expect(anonymous.login({} as never)).rejects.toThrow(/id/);
  });
});

describe('requireAuth middleware', () => {
  it('rejects guests with 401 and lets authenticated sessions pass', async () => {
    const guest = new HttpContext(new Request('http://localhost/'), new Application());
    guest.session = makeSession();
    await expect(compose([requireAuth()], async () => new Response('ok'))(guest)).rejects.toThrow(
      /terautentikasi/,
    );

    const member = new HttpContext(new Request('http://localhost/'), new Application());
    const session = makeSession();
    session.set('auth_id', 7);
    member.session = session;
    const response = await compose([requireAuth()], async () => new Response('ok'))(member);
    expect(await response.text()).toBe('ok');
  });
});
