import { describe, expect, it } from 'vitest';
import { Guard, TokenGuard, createAuthManager, decodeTokenPayload, isTokenExpired } from './index.js';

describe('authentication guards', () => {
  it('validates credentials and resolves users through a provider', async () => {
    const user = { id: 7, email: 'demo@example.test' };
    const guard = new Guard({
      findById: async (id: string | number) => id === 7 ? user : null,
      validate: async (credentials: Record<string, unknown>) =>
        credentials.password === 'correct' ? user : null,
    });
    expect(guard.guest()).toBe(true);
    await expect(guard.attempt({ password: 'wrong' })).resolves.toBeNull();
    await expect(guard.attempt({ password: 'correct' })).resolves.toEqual(user);
    expect(guard.check()).toBe(true);
    expect(guard.user()).toEqual(user);
    guard.logout();
    await expect(guard.loginUsingId(7)).resolves.toEqual(user);
    await expect(guard.loginUsingId(8)).resolves.toBeNull();
  });

  it('clears previous identity after failed credential and ID lookups', async () => {
    const user = { id: 7 };
    const guard = new Guard({
      findById: async (id: string | number) => id === 7 ? user : null,
      validate: async (credentials: Record<string, unknown>) =>
        credentials.password === 'correct' ? user : null,
    });

    guard.login(user);
    await expect(guard.attempt({ password: 'wrong' })).resolves.toBeNull();
    expect(guard.guest()).toBe(true);

    guard.login(user);
    await expect(guard.loginUsingId(404)).resolves.toBeNull();
    expect(guard.guest()).toBe(true);
  });

  it('fails closed when credential or token verification throws', async () => {
    const user = { id: 1 };
    const guard = new Guard({
      findById: async () => user,
      validate: async () => { throw new Error('provider unavailable'); },
    });
    guard.login(user);
    await expect(guard.attempt({ password: 'correct' })).rejects.toThrow('provider unavailable');
    expect(guard.guest()).toBe(true);

    const tokenGuard = new TokenGuard(async (token) => {
      if (token === 'valid') return { sub: 'user-1' };
      throw new Error('verifier unavailable');
    });
    await expect(tokenGuard.fromToken('valid')).resolves.toEqual({ sub: 'user-1' });
    await expect(tokenGuard.fromToken('unavailable')).rejects.toThrow('verifier unavailable');
    expect(tokenGuard.guest()).toBe(true);
  });


  it('prevents stale asynchronous authentication from overwriting newer state', async () => {
    let resolveOld!: (user: { id: number } | null) => void;
    let resolveNew!: (user: { id: number } | null) => void;
    const guard = new Guard<{ id: number }>({
      findById: async () => null,
      validate: (credentials) => new Promise((resolve) => {
        if (credentials.request === 'old') resolveOld = resolve;
        else resolveNew = resolve;
      }),
    });

    const oldAttempt = guard.attempt({ request: 'old' });
    const newAttempt = guard.attempt({ request: 'new' });
    resolveNew({ id: 2 });
    await expect(newAttempt).resolves.toEqual({ id: 2 });
    resolveOld({ id: 1 });
    await expect(oldAttempt).resolves.toEqual({ id: 1 });
    expect(guard.user()).toEqual({ id: 2 });

    let resolvePending!: (user: { id: number } | null) => void;
    const pendingGuard = new Guard<{ id: number }>({
      findById: async () => null,
      validate: () => new Promise((resolve) => { resolvePending = resolve; }),
    });
    const pending = pendingGuard.attempt({});
    pendingGuard.login({ id: 3 });
    resolvePending({ id: 4 });
    await pending;
    expect(pendingGuard.user()).toEqual({ id: 3 });
  });

  it('prevents pending token verification from overwriting a newer login', async () => {
    let resolveToken!: (payload: { sub: string } | null) => void;
    const guard = new TokenGuard(() => new Promise((resolve) => { resolveToken = resolve; }));
    const pending = guard.fromToken('slow-token');
    guard.login({ sub: 'manual-user' });
    resolveToken({ sub: 'token-user' });
    await pending;
    expect(guard.user()).toEqual({ sub: 'manual-user' });
  });

  it('routes default and named guards through AuthManager', async () => {
    const manager = createAuthManager<{ id: number }>();
    const apiGuard = new Guard<{ id: number }>();
    apiGuard.login({ id: 9 });
    manager.extend('api', apiGuard);
    expect(manager.getDefaultGuard()).toBe('web');
    expect(manager.guard('api').user()).toEqual({ id: 9 });
    expect(() => manager.guard('missing')).toThrow();
    await manager.logout('api');
    expect(manager.guest('api')).toBe(true);
  });

  it('clears token guard state after an invalid token and decodes payload safely', async () => {
    const guard = new TokenGuard(async (token) => token === 'valid' ? { sub: 'user-1' } : null);
    await expect(guard.fromToken('valid')).resolves.toEqual({ sub: 'user-1' });
    await expect(guard.fromToken('invalid')).resolves.toBeNull();
    expect(guard.guest()).toBe(true);
    const payload = btoa(JSON.stringify({ sub: 'user-2' })).replace(/=/g, '');
    expect(decodeTokenPayload(`header.${payload}.signature`)).toEqual({ sub: 'user-2' });
    expect(decodeTokenPayload('not-a-token')).toBeNull();
  });

  it('rejects decoded payloads that do not satisfy the TokenPayload contract', () => {
    const encode = (value: unknown) =>
      btoa(JSON.stringify(value)).replace(/=/g, '').replaceAll('+', '-').replaceAll('/', '_');
    expect(decodeTokenPayload(`header.${encode([])}.signature`)).toBeNull();
    expect(decodeTokenPayload(`header.${encode({ sub: 7 })}.signature`)).toBeNull();
    expect(decodeTokenPayload(`header.${encode({ sub: 'user-1', exp: 'later' })}.signature`)).toBeNull();
    expect(decodeTokenPayload(`header.${encode({ sub: 'user-1', iat: Number.NaN })}.signature`)).toBeNull();
    expect(decodeTokenPayload(`header.${encode({ sub: 'user-1', exp: 10, iat: 2 })}.signature`))
      .toMatchObject({ sub: 'user-1', exp: 10, iat: 2 });
  });

  it('checks expiration with optional clock skew', () => {
    expect(isTokenExpired({ sub: 'x', exp: 10 }, 0, 10_000)).toBe(true);
    expect(isTokenExpired({ sub: 'x', exp: 10 }, 5, 10_000)).toBe(false);
    expect(isTokenExpired({ sub: 'x' }, 0, 10_000)).toBe(false);
  });
});
