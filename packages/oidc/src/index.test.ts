import { describe, expect, it } from 'vitest';
import { validateClaims } from './index.js';

const claims = {
  iss: 'https://issuer.example.test',
  sub: 'user-1',
  aud: 'client-1',
  exp: 2_000,
  iat: 1_000,
};

describe('OIDC claim validation', () => {
  it('rejects invalid clock skew and non-finite timestamps', () => {
    expect(validateClaims(claims, { now: 1_500, clockSkewSeconds: -1 }).valid).toBe(false);
    expect(validateClaims(claims, { now: Number.NaN }).valid).toBe(false);
    expect(validateClaims({ ...claims, exp: Number.POSITIVE_INFINITY }, { now: 1_500 }).valid).toBe(false);
  });

  it('validates expiry, issued-at, issuer, audience and nonce', () => {
    expect(validateClaims(claims, { now: 2_100, clockSkewSeconds: 0 }).valid).toBe(false);
    expect(validateClaims(claims, { now: 900, clockSkewSeconds: 0 }).valid).toBe(false);
    expect(validateClaims(claims, {
      now: 1_500, issuer: claims.iss, audience: claims.aud, nonce: 'expected',
    }).valid).toBe(false);
    expect(validateClaims(claims, { now: 1_500, issuer: claims.iss, audience: claims.aud }).valid).toBe(true);
  });
});
