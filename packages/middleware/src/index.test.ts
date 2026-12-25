import type { HttpContextContract, Middleware } from '@quoravel/contracts';
import { describe, expect, it } from 'vitest';
import { MiddlewareRegistry, compose, except, only, when } from './index.js';

const context = (url = 'https://example.test/admin') =>
  ({ request: new Request(new URL(url, 'https://example.test')) }) as HttpContextContract;
const response = () => new Response('ok');

describe('middleware composition', () => {
  it('executes onion middleware in deterministic order', async () => {
    const calls: string[] = [];
    const layer = (name: string): Middleware => async (_ctx, next) => {
      calls.push(`${name}:before`);
      const result = await next();
      calls.push(`${name}:after`);
      return result;
    };
    const result = await compose(layer('a'), layer('b'))(context(), async () => {
      calls.push('handler');
      return response();
    });
    expect(result.status).toBe(200);
    expect(calls).toEqual(['a:before', 'b:before', 'handler', 'b:after', 'a:after']);
  });

  it('rejects calling next more than once', async () => {
    const broken: Middleware = async (_ctx, next) => {
      await next();
      return next();
    };
    await expect(compose(broken)(context(), async () => response())).rejects.toThrow('next() dipanggil lebih dari sekali');
  });

  it('applies conditional path wrappers only when their predicate matches', async () => {
    const calls: string[] = [];
    const middleware: Middleware = async (_ctx, next) => {
      calls.push('middleware');
      return next();
    };
    const handler = async () => { calls.push('handler'); return response(); };
    await only(['/admin'], middleware)(context('/admin/users'), handler);
    await except(['/admin'], middleware)(context('/admin/users'), handler);
    await when(false, middleware)(context(), handler);
    await when(true, middleware)(context(), handler);
    expect(calls).toEqual(['middleware', 'handler', 'handler', 'handler', 'middleware', 'handler']);
  });

  it('returns defensive group arrays and resolves named middleware', () => {
    const registry = new MiddlewareRegistry();
    const first: Middleware = async (_ctx, next) => next();
    registry.register('web', first);
    const exposed = registry.get('web');
    exposed.length = 0;
    expect(registry.has('web')).toBe(true);
    expect(registry.resolve(['web', 'missing'])).toEqual([first]);
    registry.clear();
    expect(registry.has('web')).toBe(false);
  });
});
