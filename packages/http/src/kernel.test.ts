import { describe, expect, it } from 'vitest';
import { Application, Container, NotFoundError } from '@quoravel/core';
import type { Middleware } from '@quoravel/contracts';
import { HttpKernel } from './kernel.js';
import { Router } from './router.js';
import { HttpContext } from './context.js';

function makeKernel(env: 'development' | 'production' = 'development') {
  const app = new Application();
  const router = new Router();
  const kernel = new HttpKernel({
    router,
    container: app,
    env,
    health: { enabled: true, name: 'test-app', version: '9.9.9' },
  });
  return { app, router, kernel };
}

describe('HttpKernel', () => {
  it('dispatches a route with params and adds a request id', async () => {
    const { router, kernel } = makeKernel();
    router.get('/hello/:name', (ctx) => ctx.json({ name: ctx.param('name') }));

    const response = await kernel.handle(new Request('http://localhost/hello/world'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ name: 'world' });
    expect(response.headers.get('x-request-id')).toMatch(/^req_/);
  });

  it('rejects malformed request ids instead of reflecting log-injection input', async () => {
    const { router, kernel } = makeKernel();
    router.get('/id', (ctx) => ctx.json({ requestId: ctx.requestId }));
    const response = await kernel.handle(new Request('http://localhost/id', {
      headers: { 'x-request-id': 'attacker\tforged-log-entry' },
    }));
    const payload = await response.json() as { requestId: string };
    expect(payload.requestId).toMatch(/^req_/);
    expect(payload.requestId).not.toContain('\n');
  });

  it('returns 404 for unknown routes', async () => {
    const { kernel } = makeKernel();
    const response = await kernel.handle(new Request('http://localhost/nope'));
    expect(response.status).toBe(404);
    const payload = (await response.json()) as { error: { code: string } };
    expect(payload.error.code).toBe('NOT_FOUND');
  });

  it('returns 405 with an Allow header and handles OPTIONS', async () => {
    const { router, kernel } = makeKernel();
    router.post('/only-post', () => new Response('ok'));

    const notAllowed = await kernel.handle(new Request('http://localhost/only-post'));
    expect(notAllowed.status).toBe(405);
    expect(notAllowed.headers.get('allow')).toBe('POST');

    const options = await kernel.handle(
      new Request('http://localhost/only-post', { method: 'OPTIONS' }),
    );
    expect(options.status).toBe(204);
    expect(options.headers.get('allow')).toBe('POST');
  });

  it('serves the health endpoint with the configured version', async () => {
    const { kernel } = makeKernel();
    const response = await kernel.handle(new Request('http://localhost/_quoravel/health'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', name: 'test-app', version: '9.9.9' });
  });

  it('does not report an obsolete framework version when no health version is configured', async () => {
    const kernel = new HttpKernel({ router: new Router(), container: new Application() });
    const response = await kernel.handle(new Request('http://localhost/_quoravel/health'));
    expect(await response.json()).toEqual({ status: 'ok', name: 'quoravel-app', version: 'unknown' });
  });

  it('normalizes HttpException errors with request id', async () => {
    const { router, kernel } = makeKernel();
    router.get('/missing', () => {
      throw new NotFoundError('Data hilang');
    });

    const response = await kernel.handle(new Request('http://localhost/missing'));
    expect(response.status).toBe(404);
    const payload = (await response.json()) as {
      error: { code: string; message: string; requestId?: string };
    };
    expect(payload.error.code).toBe('NOT_FOUND');
    expect(payload.error.message).toBe('Data hilang');
    expect(payload.error.requestId).toBeTruthy();
  });

  it('uses APP_ENV to hide errors when the kernel environment is omitted', async () => {
    const previous = process.env.APP_ENV;
    process.env.APP_ENV = 'production';
    try {
      const router = new Router();
      router.get('/boom', () => {
        throw new Error('detail rahasia');
      });
      const kernel = new HttpKernel({ router, container: new Application() });
      const response = await kernel.handle(new Request('http://localhost/boom'));
      const payload = (await response.json()) as { error: { message: string; stack?: string } };
      expect(payload.error.message).toBe('Terjadi kesalahan internal.');
      expect(payload.error.stack).toBeUndefined();
    } finally {
      if (previous === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = previous;
    }
  });

  it('hides internal error messages in production', async () => {
    const { router, kernel } = makeKernel('production');
    router.get('/boom', () => {
      throw new Error('rahasia internal');
    });

    const response = await kernel.handle(new Request('http://localhost/boom'));
    expect(response.status).toBe(500);
    const payload = (await response.json()) as { error: { message: string } };
    expect(payload.error.message).toBe('Terjadi kesalahan internal.');
  });

  it('runs global middleware even when no route matches', async () => {
    const seen: string[] = [];
    const middleware: Middleware = async (_ctx, next) => {
      seen.push('global');
      return next();
    };
    const kernel = new HttpKernel({
      router: new Router(),
      container: new Application(),
      globalMiddleware: [middleware],
    });

    const response = await kernel.handle(new Request('http://localhost/missing'));
    expect(response.status).toBe(404);
    expect(seen).toEqual(['global']);
  });

  it('runs request hooks and disposes the scoped container', async () => {
    const app = new Application();
    const events: string[] = [];
    app.scoped('resource', (container) => {
      (container as Container).onDispose(() => {
        events.push('disposed');
      });
      return {};
    });

    const router = new Router();
    router.get('/x', (ctx) => {
      ctx.container.resolve('resource');
      events.push('handler');
      return ctx.text('ok');
    });

    const kernel = new HttpKernel({
      router,
      container: app,
      hooks: {
        onRequest: () => {
          events.push('request');
        },
        onTerminate: () => {
          events.push('terminate');
        },
      },
    });

    await kernel.handle(new Request('http://localhost/x'));
    expect(events).toEqual(['request', 'handler', 'disposed', 'terminate']);
  });

  it('ignores errors thrown by onTerminate', async () => {
    const router = new Router();
    router.get('/ok', () => new Response('ok'));
    const kernel = new HttpKernel({
      router,
      container: new Application(),
      hooks: {
        onTerminate: () => {
          throw new Error('hook rusak');
        },
      },
    });

    const response = await kernel.handle(new Request('http://localhost/ok'));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('ok');
  });

  it('calls onError for unhandled route errors', async () => {
    const errors: unknown[] = [];
    const router = new Router();
    router.get('/boom', () => {
      throw new Error('kaboom');
    });
    const kernel = new HttpKernel({
      router,
      container: new Application(),
      hooks: { onError: (error) => errors.push(error) },
    });

    const response = await kernel.handle(new Request('http://localhost/boom'));
    expect(response.status).toBe(500);
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toBe('kaboom');
  });

  it('passes through global and route middleware in order', async () => {
    const app = new Application();
    const order: string[] = [];
    const wrap = (name: string) => async (_ctx: unknown, next: () => Promise<Response>) => {
      order.push(name);
      return next();
    };
    const router = new Router();
    router.get('/x', () => {
      order.push('handler');
      return new Response('ok');
    }, { middleware: [wrap('route')] });

    const kernel = new HttpKernel({ router, container: app, globalMiddleware: [wrap('global')] });
    await kernel.handle(new Request('http://localhost/x'));
    expect(order).toEqual(['global', 'route', 'handler']);
  });
});

describe('HttpContext', () => {
  it('parses and caches JSON input', async () => {
    const app = new Application();
    const request = new Request('http://localhost/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ a: 1 }),
    });
    const ctx = new HttpContext(request, app);
    expect(await ctx.input()).toEqual({ a: 1 });
    expect(await ctx.input()).toEqual({ a: 1 });
  });

  it('enforces the body limit while reading input', async () => {
    const request = new Request('http://localhost/', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'x'.repeat(100),
    });
    const ctx = new HttpContext(request, new Application());
    await expect(ctx.input({ limit: 10 })).rejects.toThrow(/melebihi batas/);
  });

  it('builds JSON, HTML and redirect responses', async () => {
    const app = new Application();
    const ctx = new HttpContext(new Request('http://localhost/'), app);

    const jsonResponse = ctx.json({ ok: true });
    expect(jsonResponse.headers.get('content-type')).toContain('application/json');
    expect(await jsonResponse.json()).toEqual({ ok: true });

    const htmlResponse = ctx.html('<p>hi</p>');
    expect(htmlResponse.headers.get('content-type')).toContain('text/html');

    const redirect = ctx.redirect('/next');
    expect(redirect.status).toBe(302);
    expect(redirect.headers.get('location')).toBe('/next');
  });

  it('attaches cookies set during the request', () => {
    const app = new Application();
    const ctx = new HttpContext(new Request('http://localhost/'), app);
    ctx.cookies.set('demo', 'value', { httpOnly: true });
    expect(ctx.json({}).headers.getSetCookie()[0]).toContain('demo=value');
  });
});
