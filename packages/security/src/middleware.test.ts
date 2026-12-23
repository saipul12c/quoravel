import { afterEach, describe, expect, it, vi } from 'vitest';
import { Application } from '@quoravel/core';
import { HttpContext, compose } from '@quoravel/http';
import { bodyLimit, cors, rateLimit, securityHeaders } from './middleware.js';

const makeCtx = (init: RequestInit = {}): HttpContext =>
  new HttpContext(new Request('http://localhost/', init), new Application());

describe('security middleware', () => {
  afterEach(() => vi.useRealTimers());

  it('sets baseline security headers', async () => {
    const response = await compose([securityHeaders()], async () => new Response('ok'))(makeCtx());
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(response.headers.get('content-security-policy')).toContain("object-src 'none'");
    expect(response.headers.get('content-security-policy')).toContain("frame-src 'none'");
    expect(response.headers.get('strict-transport-security')).toBeNull();
  });

  it('loosens connect-src in dev and supports custom CSP/HSTS', async () => {
    const dev = await compose([securityHeaders({ dev: true, hsts: true })], async () => new Response('ok'))(makeCtx());
    expect(dev.headers.get('content-security-policy')).toContain('ws:');
    expect(dev.headers.get('strict-transport-security')).toContain('max-age');
    const custom = await compose([securityHeaders({ csp: "default-src 'none'" })], async () => new Response('ok'))(makeCtx());
    expect(custom.headers.get('content-security-policy')).toBe("default-src 'none'");
  });

  it('applies CORS only for allowlisted origins and preserves Vary', async () => {
    const middleware = cors({ origins: ['https://app.test'], credentials: true });
    const allowed = await compose([middleware], async () => new Response('ok', { headers: { vary: 'Accept-Encoding' } }))(
      makeCtx({ headers: { origin: 'https://app.test' } }),
    );
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://app.test');
    expect(allowed.headers.get('access-control-allow-credentials')).toBe('true');
    expect(allowed.headers.get('vary')).toBe('Accept-Encoding, Origin');
    const denied = await compose([middleware], async () => new Response('ok'))(makeCtx({ headers: { origin: 'https://evil.test' } }));
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('answers preflight requests', async () => {
    const response = await compose([cors({ origins: ['https://app.test'] })], async () => new Response('no'))(
      makeCtx({ method: 'OPTIONS', headers: { origin: 'https://app.test', 'access-control-request-method': 'POST' } }),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-methods')).toContain('POST');
  });

  it('rate limits per key within the window', async () => {
    vi.useFakeTimers();
    const run = compose([rateLimit({ limit: 2, windowMs: 1000, key: () => 'fixed' })], async () => new Response('ok'));
    expect((await run(makeCtx())).status).toBe(200);
    expect((await run(makeCtx())).status).toBe(200);
    const limited = await run(makeCtx());
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBeTruthy();
    vi.advanceTimersByTime(1100);
    expect((await run(makeCtx())).status).toBe(200);
  });

  it('bounds distinct-key memory and fails closed at capacity', async () => {
    let key = 'one';
    const run = compose([rateLimit({ limit: 10, maxKeys: 1, key: () => key })], async () => new Response('ok'));
    expect((await run(makeCtx())).status).toBe(200);
    key = 'two';
    const full = await run(makeCtx());
    expect(full.status).toBe(503);
    expect((await full.json()).error.code).toBe('RATE_LIMIT_CAPACITY');
  });

  it('rejects invalid limiter and body-limit configuration', () => {
    expect(() => rateLimit({ limit: 0 })).toThrow(RangeError);
    expect(() => rateLimit({ maxKeys: 0 })).toThrow(RangeError);
    expect(() => bodyLimit(-1)).toThrow(RangeError);
  });

  it('rejects oversized bodies by Content-Length', async () => {
    const run = compose([bodyLimit(10)], async () => new Response('ok'));
    const large = await run(makeCtx({ method: 'POST', headers: { 'content-length': '100' }, body: 'x'.repeat(100) }));
    expect(large.status).toBe(413);
  });

  it('enforces the streaming limit when Content-Length is absent and caches parsed input', async () => {
    const oversized = compose([bodyLimit(10)], async () => new Response('should not run'));
    const rejected = await oversized(makeCtx({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: 'long-value' }) }));
    expect(rejected.status).toBe(413);

    const accepted = compose([bodyLimit(100)], async (ctx) => {
      const input = await ctx.input<{ value: string }>();
      return Response.json(input);
    });
    const response = await accepted(makeCtx({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: 'ok' }) }));
    expect(await response.json()).toEqual({ value: 'ok' });
  });
});
