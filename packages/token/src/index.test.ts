import { describe, expect, it } from 'vitest';
import { createToken, decodeToken, verifyToken } from './index.js';

describe('signed token lifecycle', () => {
  it('creates and verifies HS256 tokens with issuer, audience, and expiry claims', async () => {
    const token = await createToken({ sub: 'user-1' }, 'strong-test-secret', {
      ttlSeconds: 300,
      issuer: 'quoravel.test',
      audience: 'api',
      now: 1_000,
    });
    expect(decodeToken(token)).toMatchObject({
      sub: 'user-1',
      iat: 1_000,
      exp: 1_300,
      iss: 'quoravel.test',
      aud: 'api',
    });
    await expect(verifyToken(token, 'strong-test-secret', {
      issuer: 'quoravel.test',
      audience: 'api',
      now: 1_100,
    })).resolves.toMatchObject({ valid: true, payload: { sub: 'user-1' } });
  });

  it('rejects malformed, tampered, expired, and incorrectly scoped tokens', async () => {
    const token = await createToken({ sub: 'user-1' }, 'secret', { ttlSeconds: 10, now: 100 });
    await expect(verifyToken('not-a-token', 'secret')).resolves.toEqual({ valid: false, reason: 'malformed' });
    const [header, payload, signature] = token.split('.');
    const tampered = `${header}.${payload}x.${signature}`;
    await expect(verifyToken(tampered, 'secret', { now: 101 })).resolves.toMatchObject({
      valid: false,
      reason: 'signature',
    });
    await expect(verifyToken(token, 'secret', { now: 200, clockSkewSeconds: 0 })).resolves.toEqual({
      valid: false,
      reason: 'expired',
    });
    await expect(verifyToken(token, 'secret', { issuer: 'other', now: 101 })).resolves.toEqual({
      valid: false,
      reason: 'issuer',
    });
    await expect(verifyToken(token, 'secret', { audience: 'other', now: 101 })).resolves.toEqual({
      valid: false,
      reason: 'audience',
    });
  });

  it('rejects invalid token creation options', async () => {
    await expect(createToken({ sub: 'x' }, '', { now: 1 })).rejects.toThrow();
    await expect(createToken({ sub: 'x' }, 'secret', { ttlSeconds: -1 })).rejects.toThrow();
    await expect(createToken({ sub: 'x' }, 'secret', { ttlSeconds: Number.NaN })).rejects.toThrow();
  });
});
