import { describe, expect, it } from 'vitest';
import { clientIp, ipMatches, parseQuery, readBody, readTextWithLimit, REMOTE_ADDRESS } from './request.js';

describe('request helpers', () => {
  it('parses query strings', () => {
    expect(parseQuery('http://localhost/?a=1&b=dua')).toEqual({ a: '1', b: 'dua' });
    expect(parseQuery(new URL('http://localhost/'))).toEqual({});
  });

  it('keeps prototype-sensitive query names as ordinary own properties', () => {
    const query = parseQuery('http://localhost/?__proto__=safe&constructor=value');
    expect(Object.hasOwn(query, '__proto__')).toBe(true);
    expect(query['__proto__']).toBe('safe');
    expect(Object.hasOwn(query, 'constructor')).toBe(true);
    expect(query.constructor).toBe('value');
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('reads JSON and urlencoded bodies', async () => {
    const jsonRequest = new Request('http://localhost/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ a: 1 }),
    });
    expect(await readBody(jsonRequest)).toEqual({ kind: 'json', value: { a: 1 } });

    const formRequest = new Request('http://localhost/', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'a=1&b=2',
    });
    expect(await readBody(formRequest)).toEqual({ kind: 'form', value: { a: '1', b: '2' } });

    const textRequest = new Request('http://localhost/', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'halo',
    });
    expect(await readBody(textRequest)).toEqual({ kind: 'text', value: 'halo' });
  });

  it('handles empty and oversized bodies', async () => {
    expect(await readBody(new Request('http://localhost/'))).toEqual({ kind: 'empty', value: {} });

    const big = new Request('http://localhost/', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'x'.repeat(100),
    });
    await expect(readBody(big, { limit: 10 })).rejects.toThrow(/melebihi batas/);
  });

  it('rejects invalid body limits even when no body is present', async () => {
    const empty = new Request('http://localhost/');
    for (const limit of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(readBody(empty, { limit })).rejects.toThrow(/Batas ukuran body/);
      await expect(readTextWithLimit(empty, limit)).rejects.toThrow(/Batas ukuran body/);
    }
  });

  it('enforces the limit on chunked bodies without content-length', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('x'.repeat(100)));
        controller.close();
      },
    });
    const request = new Request('http://localhost/', {
      method: 'POST',
      body: stream,
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });

    expect(request.headers.get('content-length')).toBeNull();
    await expect(readBody(request, { limit: 10 })).rejects.toThrow(/melebihi batas/);
  });

  it('rejects invalid JSON', async () => {
    const request = new Request('http://localhost/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{invalid',
    });
    await expect(readBody(request)).rejects.toThrow(/JSON/);
  });

  it('matches IPs and CIDR ranges', () => {
    expect(ipMatches('10.0.0.5', '10.0.0.5')).toBe(true);
    expect(ipMatches('10.0.0.5', '10.0.0.0/24')).toBe(true);
    expect(ipMatches('10.0.1.5', '10.0.0.0/24')).toBe(false);
    expect(ipMatches('10.0.0.5', '10.0.0.0/0')).toBe(true);
    expect(ipMatches('::1', '::1')).toBe(true);
    expect(ipMatches('::1', '::/0')).toBe(true);
    expect(ipMatches('bukan-ip', '10.0.0.0/24')).toBe(false);
    expect(ipMatches('10.0.0.5', '10.0.0.0/99')).toBe(false);
    expect(ipMatches('10.0.0.5', '10.0.0.0/24abc')).toBe(false);
    expect(ipMatches('10.0.0.5', '')).toBe(false);
  });

  it('respects the IPv6 prefix length', () => {
    expect(ipMatches('::1', '::1/128')).toBe(true);
    expect(ipMatches('::1234', '::1/128')).toBe(false);
    expect(ipMatches('2001:db8::5', '2001:db8::/32')).toBe(true);
    expect(ipMatches('2001:db9::5', '2001:db8::/32')).toBe(false);
    expect(ipMatches('::ffff:10.0.0.5', '10.0.0.0/24')).toBe(true);
    expect(ipMatches('::ffff:10.0.1.5', '10.0.0.0/24')).toBe(false);
  });

  it('uses the socket peer when the direct peer is not trusted', () => {
    const request = new Request('http://localhost/', {
      headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' },
    });
    Object.defineProperty(request, REMOTE_ADDRESS, { value: '198.51.100.5', enumerable: false });

    expect(clientIp(request, ['10.0.0.0/24'])).toBe('198.51.100.5');
    expect(clientIp(request, [])).toBe('198.51.100.5');
  });

  it('walks trusted proxy chains from right to left', () => {
    const request = new Request('http://localhost/', {
      headers: { 'x-forwarded-for': '192.0.2.123, 203.0.113.9, 10.0.0.1' },
    });
    Object.defineProperty(request, REMOTE_ADDRESS, { value: '10.0.0.5', enumerable: false });

    expect(clientIp(request, ['10.0.0.0/24', '203.0.113.0/24'])).toBe('192.0.2.123');
    expect(clientIp(request, ['10.0.0.0/24'])).toBe('203.0.113.9');
  });

  it('does not trust forwarded headers when the socket peer is unavailable', () => {
    const request = new Request('http://localhost/', {
      headers: { 'x-forwarded-for': '203.0.113.9' },
    });
    expect(clientIp(request, ['10.0.0.0/24'])).toBe('unknown');
  });
});
