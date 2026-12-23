import type { Child } from '@quoravel/ui';
import type { HttpContextContract, Middleware } from '@quoravel/contracts';
import { TOKEN } from '@quoravel/contracts';
import { SecurityException, UnauthorizedError } from '@quoravel/core';
import type { Connection } from '@quoravel/orm';
import { AuthManager, CsrfManager, PasswordHasher } from '@quoravel/security';
import { renderDocument, renderToString } from '@quoravel/ui';

export interface UserRow {
  id: number;
  name: string;
  email: string;
  password: string;
  role: string;
  created_at: string;
}

/** Shared CSRF manager used by the middleware and the page renderer. */
export const csrf = new CsrfManager();

/** Argon2id when the optional `argon2` module is installed, scrypt otherwise. */
export const hasher = new PasswordHasher();

/** Per-request auth guard backed by the users table. */
export function auth(ctx: HttpContextContract): AuthManager<UserRow> {
  if (!ctx.session) throw new Error('Session belum aktif: pasang sessionMiddleware.');
  const db = ctx.container.resolve<Connection>(TOKEN.Database);

  return new AuthManager<UserRow>(ctx.session, {
    findById: async (id) => (await db.table<UserRow>('users').where('id', id).first()) ?? null,
  });
}

/** Requires a real user record, not merely an auth id in the session. */
export const requireUser: Middleware = async (ctx, next) => {
  if (!ctx.session || !(await auth(ctx).user())) {
    if (ctx.request.method === 'GET' || ctx.request.method === 'HEAD') return ctx.redirect('/login');
    throw new UnauthorizedError();
  }
  return next();
};

/** Requires the authenticated user to have the `admin` role. */
export const requireAdmin: Middleware = async (ctx, next) => {
  const user = await auth(ctx).user();
  if (!user || user.role !== 'admin') {
    if (ctx.request.method === 'GET' || ctx.request.method === 'HEAD') return ctx.redirect('/');
    throw new SecurityException('FORBIDDEN', 'Butuh akses administrator.');
  }
  return next();
};

export interface PageOptions {
  title: string;
  state?: Record<string, unknown>;
  status?: number;
}

/** Renders a UI tree to a full HTML document (SSR). */
export function renderPage(ctx: HttpContextContract, view: Child, options: PageOptions): Response {
  if (!ctx.session) throw new Error('Session belum aktif: pasang sessionMiddleware.');

  const body = renderToString(view);
  const state = { csrfToken: csrf.token(ctx.session), ...(options.state ?? {}) };

  const html = renderDocument({
    title: options.title,
    body,
    state,
    head: '<link rel="stylesheet" href="/assets/app.css">',
  });

  return ctx.html(html, options.status ? { status: options.status } : {});
}
