import { describe, expect, it } from 'vitest';
import { defineRoutes, resource } from './index.js';

describe('router DSL', () => {
  it('registers resource actions and honors only/except options', () => {
    const handler = async () => new Response('ok');
    const router = defineRoutes((routes) => {
      resource(routes, 'posts', {
        index: handler, show: handler, store: handler, update: handler, destroy: handler,
      }, { except: ['destroy'], param: 'postId' });
    });
    expect(router.match('GET', '/posts')).not.toBeNull();
    expect(router.match('POST', '/posts')).not.toBeNull();
    expect(router.match('GET', '/posts/123')).not.toBeNull();
    expect(router.match('PUT', '/posts/123')).not.toBeNull();
    expect(router.match('PATCH', '/posts/123')).not.toBeNull();
    expect(router.match('DELETE', '/posts/123')).toBeNull();
  });
});
