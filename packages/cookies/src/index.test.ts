import { describe, expect, it } from 'vitest';
import { CookieJar, parseCookieHeader, serializeCookie } from './index.js';

describe('cookie helpers', () => {
  it('parses encoded values, spaces, duplicate keys, and malformed escapes safely', () => {
    expect(parseCookieHeader('a=hello%20world; b=x%3Dy; a=last; broken=%E0%A4%A')).toEqual({
      a: 'last',
      b: 'x=y',
      broken: '%E0%A4%A',
    });
  });

  it('serializes cookie attributes and rejects invalid names', () => {
    const cookie = serializeCookie('session', 'a b', {
      path: '/',
      maxAge: 12.9,
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
    });
    expect(cookie).toContain('session=a%20b');
    expect(cookie).toContain('Max-Age=12');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(() => serializeCookie('bad;name', 'x')).toThrow();
  });

  it('manages request and response cookie headers', () => {
    const jar = new CookieJar('theme=dark');
    jar.set('session', 'abc', { httpOnly: true, path: '/' }).delete('legacy');
    expect(jar.get('theme')).toBe('dark');
    expect(jar.toHeader()).toContain('theme=dark');
    expect(jar.toSetCookieHeaders()).toEqual(expect.arrayContaining([
      expect.stringContaining('session=abc; Path=/; HttpOnly'),
      expect.stringContaining('legacy=; Max-Age=0'),
    ]));
    jar.clear();
    expect(jar.all).toHaveLength(0);
  });
});
