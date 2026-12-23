import { describe, expect, it } from 'vitest';
import { Application, NotFoundError } from '@quoravel/core';
import { HttpContext } from '@quoravel/http';
import { defineAction } from './action.js';
import { createRpcClient } from './client.js';
import type { Action } from './action.js';
import { ActionError } from './errors.js';
import { actionHash, createActionManifest } from './manifest.js';
import { createRpcHandler } from './server.js';
import { v } from './schema.js';
import type { Schema } from './schema.js';

function makeCtx(method: string, path: string, body?: unknown): HttpContext {
  const request = new Request(`http://localhost${path}`, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  return new HttpContext(request, new Application());
}

const echo = defineAction({
  name: 'echo',
  file: 'test/actions.ts',
  input: v.object({ message: v.string({ min: 1 }) }),
  handler: async (input) => ({ echoed: input.message }),
});

const echoHash = actionHash('echo', 'test/actions.ts');

describe('RPC server handler', () => {
  const handler = createRpcHandler({ manifest: createActionManifest([echo]), env: 'development' });

  it('returns an ok envelope for a valid action call', async () => {
    const response = await handler(
      makeCtx('POST', `/_quoravel/rpc/${echoHash}`, { message: 'halo' }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, data: { echoed: 'halo' } });
  });

  it('returns 422 with per-field errors', async () => {
    const response = await handler(makeCtx('POST', `/_quoravel/rpc/${echoHash}`, { message: '' }));
    expect(response.status).toBe(422);
    const payload = (await response.json()) as {
      ok: boolean;
      error: { code: string; fields: Record<string, string[]> };
    };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe('VALIDATION_ERROR');
    expect(payload.error.fields.message).toBeDefined();
  });

  it('returns 404 for unknown hashes and 405 for non-POST', async () => {
    const unknown = await handler(makeCtx('POST', '/_quoravel/rpc/deadbeefdeadbeef', {}));
    expect(unknown.status).toBe(404);

    const wrongMethod = await handler(makeCtx('GET', `/_quoravel/rpc/${echoHash}`));
    expect(wrongMethod.status).toBe(405);
  });

  it('maps thrown HttpExceptions to the error envelope', async () => {
    const failing = defineAction({
      name: 'failing',
      file: 'f.ts',
      handler: () => {
        throw new NotFoundError('Tidak ada.');
      },
    });
    const failHandler = createRpcHandler({ manifest: createActionManifest([failing]) });

    const response = await failHandler(
      makeCtx('POST', `/_quoravel/rpc/${actionHash('failing', 'f.ts')}`, {}),
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Tidak ada.' },
    });
  });

  it('runs action middleware around the handler', async () => {
    const order: string[] = [];
    const guarded = defineAction({
      name: 'guarded',
      file: 'g.ts',
      middleware: [
        async (_ctx, next) => {
          order.push('before');
          const response = await next();
          order.push('after');
          return response;
        },
      ],
      handler: () => {
        order.push('handler');
        return 'ok';
      },
    });

    const guardedHandler = createRpcHandler({ manifest: createActionManifest([guarded]) });
    await guardedHandler(makeCtx('POST', `/_quoravel/rpc/${actionHash('guarded', 'g.ts')}`, {}));
    expect(order).toEqual(['before', 'handler', 'after']);
  });
});

describe('RPC client', () => {
  interface DemoActions {
    toggle: Action<{ id: number }, { done: number }>;
  }

  const manifest = {
    toggle: {
      hash: 'abc123abc123abc1',
      input: v.object({ id: v.number({ int: true }) }) as Schema<unknown>,
    },
  };

  it('validates, sends CSRF header and returns typed data', async () => {
    const calls: Array<{ input: string; init?: RequestInit }> = [];
    const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ input: String(input), ...(init ? { init } : {}) });
      return new Response(JSON.stringify({ ok: true, data: { done: 1 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const client = createRpcClient<DemoActions>(manifest, {
      fetch: fakeFetch,
      csrfToken: () => 'csrf-1',
    });

    const result = await client.toggle({ id: 2 });
    expect(result).toEqual({ done: 1 });
    expect(calls[0]?.input).toBe('/_quoravel/rpc/abc123abc123abc1');
    expect(new Headers(calls[0]?.init?.headers).get('x-csrf-token')).toBe('csrf-1');
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ id: 2 }));
  });

  it('rejects invalid input before fetching', async () => {
    let fetched = false;
    const fakeFetch = (async () => {
      fetched = true;
      return new Response('{}');
    }) as typeof fetch;

    const client = createRpcClient<DemoActions>(manifest, { fetch: fakeFetch });
    await expect(client.toggle({ id: 1.5 })).rejects.toBeInstanceOf(ActionError);
    expect(fetched).toBe(false);
  });

  it('maps server error envelopes to ActionError', async () => {
    const fakeFetch = (async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: 'NOT_FOUND', message: 'Hilang', fields: { id: ['x'] }, requestId: 'req_1' },
        }),
        { status: 404, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;

    const client = createRpcClient<DemoActions>(manifest, { fetch: fakeFetch });
    try {
      await client.toggle({ id: 1 });
      expect.unreachable();
    } catch (error) {
      const actionError = error as ActionError;
      expect(actionError.code).toBe('NOT_FOUND');
      expect(actionError.status).toBe(404);
      expect(actionError.fields).toEqual({ id: ['x'] });
      expect(actionError.requestId).toBe('req_1');
    }
  });

  it('supports prototype-sensitive action names safely', () => {
    const specialManifest = JSON.parse(
      '{"__proto__":{"hash":"abc123abc123abc1"}}',
    ) as Record<string, { hash: string }>;
    const client = createRpcClient(specialManifest);
    const methods = client as unknown as Record<string, unknown>;
    expect(Object.getPrototypeOf(client)).toBeNull();
    expect(typeof methods['__proto__']).toBe('function');
  });

  it('handles non-JSON error responses', async () => {
    const fakeFetch = (async () => new Response('bad gateway', { status: 502 })) as typeof fetch;
    const client = createRpcClient<DemoActions>(manifest, { fetch: fakeFetch });
    await expect(client.toggle({ id: 1 })).rejects.toThrow(/502/);
  });
});
