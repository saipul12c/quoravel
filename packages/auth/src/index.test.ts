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
      btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\\+/g, '-').replace(/\\//g, '_');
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
