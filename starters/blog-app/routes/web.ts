import { randomBytes } from 'node:crypto';

import type { Application } from '@quoravel/core';
import type { Router } from '@quoravel/http';
import { TOKEN } from '@quoravel/contracts';
import type { Connection } from '@quoravel/orm';
import { rateLimit } from '@quoravel/security';

import { auth, csrf, hasher, renderPage, requireUser, slugify } from '../app/Support/app';
import type { UserRow } from '../app/Support/app';
import { securityConfig } from '../config';
import { HomePage } from '../resources/ui/pages/home';
import { PostPage } from '../resources/ui/pages/post';
import { LoginPage } from '../resources/ui/pages/login';
import { AdminPostsPage } from '../resources/ui/pages/admin-posts';
import { EditorPage } from '../resources/ui/pages/editor';

export interface PostRow {
  id: number;
  author_id: number;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  published: number;
  created_at: string;
  updated_at: string;
}

let dummyPasswordHash: Promise<string> | undefined;

function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= hasher.hash(randomBytes(32).toString('hex'));
  return dummyPasswordHash;
}

function readString(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  return typeof value === 'string' ? value.trim() : '';
}

function readPublished(input: Record<string, unknown>): number {
  const value = input.published;
  return value === 'on' || value === '1' || value === true || value === 1 ? 1 : 0;
}

/** Admin boleh mengelola semua post; pengguna lain hanya miliknya sendiri. */
function canManage(user: UserRow, post: { author_id: number }): boolean {
  return user.role === 'admin' || post.author_id === user.id;
}

export function registerWebRoutes(router: Router, _app: Application): void {
  router.get('/', async (ctx) => {
    const db = ctx.container.resolve<Connection>(TOKEN.Database);
    const posts = await db
      .table<PostRow>('posts')
      .where('published', 1)
      .orderBy('id', 'desc')
      .get();

    return renderPage(ctx, HomePage({ posts, user: await auth(ctx).user() }), { title: 'Quoravel Blog' });
  });

  router.get('/posts/:slug', async (ctx) => {
    const db = ctx.container.resolve<Connection>(TOKEN.Database);
    const post = await db.table<PostRow>('posts').where('slug', ctx.param('slug') ?? '').first();
    const user = await auth(ctx).user();

    if (!post || (!post.published && (!user || !canManage(user, post)))) {
      return ctx.text('Post tidak ditemukan.', { status: 404 });
    }

    return renderPage(ctx, PostPage({ post, user }), { title: post.title });
  });

  router.get('/login', async (ctx) => {
    if (await auth(ctx).user()) return ctx.redirect('/admin');
    return renderPage(ctx, LoginPage({ csrfToken: csrf.token(ctx.session!), error: null, email: '' }), {
      title: 'Masuk',
    });
  });

  router.post(
    '/login',
    async (ctx) => {
      const input = (await ctx.input()) as Record<string, unknown>;
      const email = readString(input, 'email').toLowerCase();
      const password = typeof input.password === 'string' ? input.password : '';

      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const user = await db.table<UserRow>('users').where('email', email).first();
      const storedHash = user?.password ?? (await getDummyPasswordHash());
      const verification = await hasher.verifyAndRehash(password, storedHash);

      if (!user || !verification.valid) {
        return renderPage(
          ctx,
          LoginPage({ csrfToken: csrf.token(ctx.session!), error: 'Kredensial tidak cocok.', email }),
          { title: 'Masuk', status: 401 },
        );
      }

      if (verification.replacement) {
        await db.table<UserRow>('users').where('id', user.id).update({ password: verification.replacement });
      }

      await auth(ctx).login(user);
      return ctx.redirect('/admin');
    },
    { middleware: [rateLimit({ limit: 10, trustedProxies: securityConfig.trustedProxies })] },
  );

  router.post(
    '/logout',
    async (ctx) => {
      await auth(ctx).logout();
      return ctx.redirect('/');
    },
    { middleware: [requireUser] },
  );

  router.get(
    '/admin',
    async (ctx) => {
      const user = (await auth(ctx).user())!;
      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const postQuery = db.table<PostRow>('posts');
      const posts = user.role === 'admin'
        ? await postQuery.orderBy('id', 'desc').get()
        : await postQuery.where('author_id', user.id).orderBy('id', 'desc').get();

      return renderPage(
        ctx,
        AdminPostsPage({
          posts,
          user,
          csrfToken: csrf.token(ctx.session!),
          status: ctx.session!.flashed<string>('status') ?? null,
          error: ctx.session!.flashed<string>('error') ?? null,
        }),
        { title: 'Kelola Post' },
      );
    },
    { middleware: [requireUser] },
  );

  router.get(
    '/admin/posts/new',
    async (ctx) =>
      renderPage(
        ctx,
        EditorPage({
          post: null,
          user: (await auth(ctx).user())!,
          csrfToken: csrf.token(ctx.session!),
          error: null,
        }),
        { title: 'Post Baru' },
      ),
    { middleware: [requireUser] },
  );

  router.get(
    '/admin/posts/:id/edit',
    async (ctx) => {
      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const post = await db.table<PostRow>('posts').where('id', Number(ctx.param('id'))).first();
      if (!post) return ctx.redirect('/admin');

      const user = (await auth(ctx).user())!;
      if (!canManage(user, post)) {
        ctx.session!.flash('error', 'Anda tidak berhak mengedit post ini.');
        return ctx.redirect('/admin');
      }

      return renderPage(
        ctx,
        EditorPage({
          post,
          user,
          csrfToken: csrf.token(ctx.session!),
          error: null,
        }),
        { title: 'Edit Post' },
      );
    },
    { middleware: [requireUser] },
  );

  router.post(
    '/admin/posts',
    async (ctx) => {
      const user = (await auth(ctx).user())!;
      const input = (await ctx.input()) as Record<string, unknown>;
      const title = readString(input, 'title');
      const body = readString(input, 'body');

      if (title.length < 3 || body.length < 1) {
        ctx.session!.flash('error', 'Judul minimal 3 karakter dan isi tidak boleh kosong.');
        return ctx.redirect('/admin/posts/new');
      }

      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const now = new Date().toISOString();

      await db.table('posts').insert({
        author_id: user.id,
        title,
        slug: slugify(title, randomBytes(3).toString('hex')),
        excerpt: readString(input, 'excerpt'),
        body,
        published: readPublished(input),
        created_at: now,
        updated_at: now,
      });

      ctx.session!.flash('status', 'Post dibuat.');
      return ctx.redirect('/admin');
    },
    { middleware: [requireUser] },
  );

  router.post(
    '/admin/posts/:id',
    async (ctx) => {
      const id = Number(ctx.param('id'));
      const input = (await ctx.input()) as Record<string, unknown>;
      const title = readString(input, 'title');
      const body = readString(input, 'body');

      if (!Number.isInteger(id) || title.length < 3 || body.length < 1) {
        ctx.session!.flash('error', 'Data post tidak valid.');
        return ctx.redirect('/admin');
      }

      const db = ctx.container.resolve<Connection>(TOKEN.Database);

      const existing = await db.table<PostRow>('posts').where('id', id).first();
      if (!existing) {
        ctx.session!.flash('error', 'Post tidak ditemukan.');
        return ctx.redirect('/admin');
      }

      const user = (await auth(ctx).user())!;
      if (!canManage(user, existing)) {
        ctx.session!.flash('error', 'Anda tidak berhak mengubah post ini.');
        return ctx.redirect('/admin');
      }

      await db
        .table('posts')
        .where('id', id)
        .update({
          title,
          excerpt: readString(input, 'excerpt'),
          body,
          published: readPublished(input),
          updated_at: new Date().toISOString(),
        });

      ctx.session!.flash('status', 'Post diperbarui.');
      return ctx.redirect('/admin');
    },
    { middleware: [requireUser] },
  );

  router.post(
    '/admin/posts/:id/delete',
    async (ctx) => {
      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const id = Number(ctx.param('id'));

      const existing = await db.table<PostRow>('posts').where('id', id).first();
      if (!existing) {
        ctx.session!.flash('error', 'Post tidak ditemukan.');
        return ctx.redirect('/admin');
      }

      const user = (await auth(ctx).user())!;
      if (!canManage(user, existing)) {
        ctx.session!.flash('error', 'Anda tidak berhak menghapus post ini.');
        return ctx.redirect('/admin');
      }

      await db.table('posts').where('id', id).delete();
      ctx.session!.flash('status', 'Post dihapus.');
      return ctx.redirect('/admin');
    },
    { middleware: [requireUser] },
  );
}
