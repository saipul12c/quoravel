import type { HttpContextContract } from '@quoravel/contracts';
import { TOKEN } from '@quoravel/contracts';
import type { Connection } from '@quoravel/orm';
import type { Middleware } from '@quoravel/contracts';
import { UnauthorizedError } from '@quoravel/core';
import { AuthManager } from '@quoravel/security';

export interface UserRow {
  id: number;
  name: string;
  email: string;
  password: string;
}

/** Per-request auth guard backed by the users table. */
export function auth(ctx: HttpContextContract): AuthManager<UserRow> {
  if (!ctx.session) throw new Error('Session belum aktif: pasang sessionMiddleware.');
  const db = ctx.container.resolve<Connection>(TOKEN.Database);

  return new AuthManager<UserRow>(ctx.session, {
    findById: async (id) => (await db.table<UserRow>('users').where('id', id).first()) ?? null,
  });
}

/** Requires a real user record, not merely an auth_id stored in the session. */
export const requireUser: Middleware = async (ctx, next) => {
  if (!ctx.session || !(await auth(ctx).user())) {
    if (ctx.request.method === 'GET' || ctx.request.method === 'HEAD') {
      return ctx.redirect('/login');
    }
    throw new UnauthorizedError();
  }
  return next();
};
