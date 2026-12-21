import { describe, expect, it } from 'vitest';
import { RadixRouter } from './radix-router.js';
import type { MethodNotAllowed, RouteEntry, RouteMatch } from './radix-router.js';

const handler = (): Response => new Response('ok');
const entry = (method: RouteEntry['method'], path: string): RouteEntry => ({
  method,
  path,
  handler,
  middleware: [],
});

const asMatch = (result: RouteMatch | MethodNotAllowed | null): RouteMatch => {
  if (!result || !('entry' in result)) throw new Error('expected a route match');
  return result;
};

describe('RadixRouter', () => {
  it('matches static routes', () => {
    const router = new RadixRouter();
    router.add(entry('GET', '/about'));
    expect(asMatch(router.match('GET', '/about')).entry.path).toBe('/about');
    expect(router.match('GET', '/missing')).toBeNull();
  });

  it('prefers static segments over params', () => {
    const router = new RadixRouter();
    router.add(entry('GET', '/users/:id'));
    router.add(entry('GET', '/users/me'));

    expect(asMatch(router.match('GET', '/users/me')).entry.path).toBe('/users/me');
    expect(asMatch(router.match('GET', '/users/42')).params).toEqual({ id: '42' });
  });

  it('captures wildcard tails and decodes params', () => {
    const router = new RadixRouter();
    router.add(entry('GET', '/files/*path'));
    router.add(entry('GET', '/tags/:tag'));

    expect(asMatch(router.match('GET', '/files/a/b/c.txt')).params.path).toBe('a/b/c.txt');
    expect(asMatch(router.match('GET', '/tags/hello%20world')).params.tag).toBe('hello world');
  });

  it('reports allowed methods when the path exists', () => {
    const router = new RadixRouter();
    router.add(entry('POST', '/items'));

    const result = router.match('GET', '/items');
    expect(result && 'allowed' in result ? result.allowed : null).toEqual(['POST']);
  });

  it('includes HEAD in allowed methods when GET exists', () => {
    const router = new RadixRouter();
    router.add(entry('GET', '/page'));

    const result = router.match('POST', '/page');
    expect(result && 'allowed' in result ? result.allowed : null).toEqual(['GET', 'HEAD']);
  });

  it('falls back HEAD to GET', () => {
    const router = new RadixRouter();
    router.add(entry('GET', '/page'));
    expect(asMatch(router.match('HEAD', '/page')).entry.method).toBe('GET');
  });

  it('normalizes trailing slashes and matches root', () => {
    const router = new RadixRouter();
    router.add(entry('GET', '/'));
    router.add(entry('GET', '/blog'));

    expect(asMatch(router.match('GET', '/')).entry.path).toBe('/');
    expect(asMatch(router.match('GET', '/blog/')).entry.path).toBe('/blog');
  });

  it('backtracks from static to param when a static branch dead-ends', () => {
    const router = new RadixRouter();
    router.add(entry('GET', '/users/:id/posts'));
    router.add(entry('GET', '/users/new'));

    expect(asMatch(router.match('GET', '/users/7/posts')).params).toEqual({ id: '7' });
    expect(asMatch(router.match('GET', '/users/new')).entry.path).toBe('/users/new');
  });
});
