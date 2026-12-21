import { describe, expect, it } from 'vitest';
import type { Middleware } from '@quoravel/contracts';
import { Router } from './router.js';
import type { MethodNotAllowed, RouteMatch } from './radix-router.js';

const handler = (): Response => new Response('ok');

const asMatch = (result: RouteMatch | MethodNotAllowed | null): RouteMatch => {
  if (!result || !('entry' in result)) throw new Error('expected a route match');
  return result;
};

describe('Router', () => {
  it('registers all HTTP methods', () => {
    const router = new Router();
    router.get('/a', handler);
    router.post('/b', handler);
    router.put('/c', handler);
    router.patch('/d', handler);
    router.delete('/e', handler);
    router.options('/f', handler);
    router.head('/g', handler);

    for (const [method, path] of [
      ['GET', '/a'],
      ['POST', '/b'],
      ['PUT', '/c'],
      ['PATCH', '/d'],
      ['DELETE', '/e'],
      ['OPTIONS', '/f'],
      ['HEAD', '/g'],
    ] as const) {
      expect(asMatch(router.match(method, path)).entry.method).toBe(method);
    }
  });

  it('applies group prefixes, middleware and name prefixes (nested)', () => {
    const first: Middleware = async (_ctx, next) => next();
    const second: Middleware = async (_ctx, next) => next();
    const router = new Router();

    router.group({ prefix: '/admin', middleware: [first], name: 'admin.' }, () => {
      router.group({ prefix: '/users', middleware: [second] }, () => {
        router.get('/:id', handler, { name: 'show', middleware: [first] });
      });
    });

    const match = asMatch(router.match('GET', '/admin/users/9'));
    expect(match.entry.path).toBe('/admin/users/:id');
    expect(match.entry.name).toBe('admin.show');
    expect(match.entry.middleware).toHaveLength(3);
    expect(match.params.id).toBe('9');
  });

  it('does not treat unknown methods as GET', () => {
    const router = new Router();
    router.get('/a', handler);
    const result = router.match('PROPFIND', '/a');
    expect(result && 'allowed' in result ? result.allowed : null).toEqual(['GET', 'HEAD']);
  });

  it('generates URLs for named routes', () => {
    const router = new Router();
    router.get('/users/:id', handler, { name: 'users.show' });
    router.get('/files/*path', handler, { name: 'files' });

    expect(router.url('users.show', { id: 5 })).toBe('/users/5');
    expect(router.url('files', { path: 'a/b.txt' })).toBe('/files/a/b.txt');
    expect(() => router.url('users.show')).toThrow(/wajib/);
    expect(() => router.url('missing')).toThrow(/tidak ditemukan/);
  });

  it('lists named routes', () => {
    const router = new Router();
    router.get('/a', handler, { name: 'a' });
    router.post('/b', handler);
    expect(router.routes()).toEqual([{ method: 'GET', path: '/a', name: 'a' }]);
    expect(router.has('a')).toBe(true);
  });
});
