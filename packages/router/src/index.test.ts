import { describe, expect, it } from 'vitest';
import { defineRoutes, resource } from './index.js';

describe('router DSL', () => {
  it('registers resource actions and honors only/except options', () => {
    const handler = async () => new Response('ok');
    const router = defineRoutes((routes) => {
      resource(routes, 'posts', {
        index: handler,
        show: handler,
        store: handler,
        update: handler,
        destroy: handler,
      }, { except: ['destroy'], param: 'postId' });
    });

    expect(router.match('GET', '/posts')).toBeDefined();
    expect(router.match('POST', '/posts')).toBeDefined();
    expect(router.match('GET', '/posts/123')).toBeDefined();
    expect(router.match('PUT', '/posts/123')).toBeDefined();
    expect(router.match('PATCH', '/posts/123')).toBeDefined();

    // A matching path may return a 405 descriptor; DELETE must not be allowed.
    const deleteMatch = router.match('DELETE', '/posts/123');
    expect(deleteMatch).toBeDefined();
    expect(deleteMatch && 'allowed' in deleteMatch ? deleteMatch.allowed : []).not.toContain('DELETE');
  });
});
