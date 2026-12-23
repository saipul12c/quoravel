import type { Application } from '@quoravel/core';
import type { Router } from '@quoravel/http';
import { PostRepository } from '../app/Models/Post';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export function registerWebRoutes(router: Router, _app: Application): void {
  router.get('/api/health', () => json({ status: 'ok', service: 'backend-app' }));

  router.get('/api/posts', async (ctx) => {
    const posts = await ctx.container.resolve(PostRepository).all();
    return json({ data: posts });
  });

  router.get('/api/posts/:id', async (ctx) => {
    const post = await ctx.container.resolve(PostRepository).find(Number(ctx.param('id')));
    if (!post) return json({ error: { code: 'NOT_FOUND', message: 'Post tidak ditemukan.' } }, 404);
    return json({ data: post });
  });

  router.post('/api/posts', async (ctx) => {
    const input = (await ctx.input()) as { title?: unknown; body?: unknown };
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const body = typeof input.body === 'string' ? input.body.trim() : '';

    if (title.length < 1 || title.length > 200) {
      return json(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Input tidak valid.',
            fields: { title: ['Judul wajib diisi (1-200 karakter).'] },
          },
        },
        422,
      );
    }

    const post = await ctx.container.resolve(PostRepository).create({ title, body });
    return json({ data: post }, 201);
  });

  router.delete('/api/posts/:id', async (ctx) => {
    const removed = await ctx.container.resolve(PostRepository).remove(Number(ctx.param('id')));
    if (removed === 0) return json({ error: { code: 'NOT_FOUND', message: 'Post tidak ditemukan.' } }, 404);
    return new Response(null, { status: 204 });
  });
}
