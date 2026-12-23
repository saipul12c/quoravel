import type { Child } from '@quoravel/ui';
import type { HttpContextContract, Middleware } from '@quoravel/contracts';
import { TOKEN } from '@quoravel/contracts';
import { UnauthorizedError } from '@quoravel/core';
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

export const csrf = new CsrfManager();
export const hasher = new PasswordHasher();

export function auth(ctx: HttpContextContract): AuthManager<UserRow> {
  if (!ctx.session) throw new Error('Session belum aktif: pasang sessionMiddleware.');
  const db = ctx.container.resolve<Connection>(TOKEN.Database);

  return new AuthManager<UserRow>(ctx.session, {
    findById: async (id) => (await db.table<UserRow>('users').where('id', id).first()) ?? null,
  });
}

export const requireUser: Middleware = async (ctx, next) => {
  if (!ctx.session || !(await auth(ctx).user())) {
    if (ctx.request.method === 'GET' || ctx.request.method === 'HEAD') return ctx.redirect('/login');
    throw new UnauthorizedError();
  }
  return next();
};

export interface PageOptions {
  title: string;
  state?: Record<string, unknown>;
  status?: number;
}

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

/** URL-safe slug with a random suffix to keep titles unique. */
export function slugify(title: string, suffix: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80);
  return `${base || 'post'}-${suffix}`;
}
