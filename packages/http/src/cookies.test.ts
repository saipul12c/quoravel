import { describe, expect, it } from 'vitest';
import { parseCookies, serializeCookie } from './cookies.js';

describe('cookie helpers', () => {
  it('rejects attribute injection through cookie names and options', () => {
    expect(() => serializeCookie('session; Secure', 'value')).toThrow(/Nama cookie/);
    expect(() => serializeCookie('session', 'value', { path: '/; HttpOnly' })).toThrow(/Path cookie/);
    expect(() => serializeCookie('session', 'value', { domain: 'example.test; Secure' })).toThrow(/Domain cookie/);
    expect(() => serializeCookie('session', 'value', { sameSite: 'None' })).toThrow(/Secure/);
  });

  it('requires Secure for SameSite=None', () => {
    expect(serializeCookie('session', 'value', { sameSite: 'None', secure: true })).toContain(
      'SameSite=None',
    );
  });

  it('parses prototype-sensitive cookie names into a null-prototype map', () => {
    const cookies = parseCookies('__proto__=value; session=abc');
    expect(Object.getPrototypeOf(cookies)).toBeNull();
    expect(cookies['__proto__']).toBe('value');
    expect(cookies.session).toBe('abc');
  });
});
