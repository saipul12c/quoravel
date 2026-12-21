import type { HttpContextContract } from '@quoravel/contracts';
import { TOKEN } from '@quoravel/contracts';
import type { Connection } from '@quoravel/orm';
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
