import { afterEach, describe, expect, it } from 'vitest';
import { createServer as createHttpServer } from 'node:http';
import { Application } from '@quoravel/core';
import { HttpKernel } from './kernel.js';
import { Router } from './router.js';
import { installGracefulShutdown, serve } from './server.js';
import type { RunningServer } from './server.js';

let running: RunningServer | null = null;

afterEach(async () => {
  await running?.close();
  running = null;
});

describe('Node HTTP adapter', () => {
  it('serves requests and streams responses', async () => {
    const router = new Router();
    router.get('/halo', (ctx) => ctx.json({ ok: true }));
    router.post('/echo', async (ctx) => ctx.json({ body: await ctx.input() }));
    router.get('/teks', (ctx) => ctx.text('halo dunia'));
    router.get('/redirect', (ctx) => ctx.redirect('/halo'));

    const kernel = new HttpKernel({ router, container: new Application() });
    running = serve(kernel, { port: 0, hostname: '127.0.0.1' });

    if (!running.server.listening) {
      await new Promise<void>((resolvePromise) => running!.server.once('listening', () => resolvePromise()));
    }
    const address = running.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;

    const hello = await fetch(`${base}/halo`);
    expect(hello.status).toBe(200);
    expect(await hello.json()).toEqual({ ok: true });

    const echo = await fetch(`${base}/echo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ a: 1 }),
    });
    expect(await echo.json()).toEqual({ body: { a: 1 } });

    const text = await fetch(`${base}/teks`);
    expect(await text.text()).toBe('halo dunia');

    const redirect = await fetch(`${base}/redirect`, { redirect: 'manual' });
    expect(redirect.status).toBe(302);
    expect(redirect.headers.get('location')).toBe('/halo');

    const missing = await fetch(`${base}/missing`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('x-request-id')).toBeTruthy();

    await running.close();
    running = null;
  });
});

describe('installGracefulShutdown', () => {
  it('stops the server, runs cleanup and exits 0 exactly once', async () => {
    const server = createHttpServer((_req, res) => res.end('ok'));
    await new Promise<void>((resolvePromise) => server.listen(0, '127.0.0.1', () => resolvePromise()));

    const exits: number[] = [];
    const listeners = new Map<string, Array<() => void>>();
    const fakeSignals = {
      on: (event: string, listener: () => void) => {
        listeners.set(event, [...(listeners.get(event) ?? []), listener]);
        return fakeSignals;
      },
      off: (event: string, listener: () => void) => {
        listeners.set(event, (listeners.get(event) ?? []).filter((item) => item !== listener));
        return fakeSignals;
      },
    };

    let cleanupRan = false;
    const controller = installGracefulShutdown(server, {
      exit: (code) => exits.push(code),
      signals: fakeSignals as never,
      onShutdown: () => {
        cleanupRan = true;
      },
    });

    expect(listeners.get('SIGTERM')).toHaveLength(1);
    expect(listeners.get('SIGINT')).toHaveLength(1);

    const first = controller.shutdown();
    const second = controller.shutdown();
    expect(second).toBe(first);
    await Promise.all([first, second]);

    expect(server.listening).toBe(false);
    expect(cleanupRan).toBe(true);
    expect(exits).toEqual([0]);

    controller.dispose();
    expect(listeners.get('SIGTERM')).toHaveLength(0);
    expect(listeners.get('SIGINT')).toHaveLength(0);
  });

  it('exits with code 1 when shutdown cleanup fails', async () => {
    const server = createHttpServer();
    await new Promise<void>((resolvePromise) => server.listen(0, '127.0.0.1', () => resolvePromise()));

    const exits: number[] = [];
    const controller = installGracefulShutdown(server, {
      exit: (code) => exits.push(code),
      onShutdown: () => {
        throw new Error('database cleanup failed');
      },
    });

    await controller.shutdown();

    expect(server.listening).toBe(false);
    expect(exits).toEqual([1]);
    controller.dispose();
  });
});
