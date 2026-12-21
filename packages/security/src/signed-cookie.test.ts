import { describe, expect, it } from 'vitest';
import { signValue, unsignValue } from './signed-cookie.js';

describe('signed cookies', () => {
  const secret = 'test-secret';

  it('signs and verifies values', () => {
    const signed = signValue('user=1', secret);
    expect(signed).toBe(`user=1.${signed.split('.')[1]}`);
    expect(unsignValue(signed, secret)).toBe('user=1');
  });

  it('rejects tampered or wrongly-keyed values', () => {
    const signed = signValue('user=1', secret);
    expect(unsignValue(signed, 'other-secret')).toBeNull();
    expect(unsignValue(`${signed}x`, secret)).toBeNull();
    expect(unsignValue('tanpa-titik', secret)).toBeNull();
    expect(unsignValue('.abc', secret)).toBeNull();
  });
});
