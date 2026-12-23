import { createHash } from 'node:crypto';

import type { HttpContextContract, Middleware } from '@quoravel/contracts';
import { TOKEN } from '@quoravel/contracts';
import { UnauthorizedError } from '@quoravel/core';
import type { Connection } from '@quoravel/orm';
import { TokenGuard, isTokenExpired } from '@quoravel/auth';
import { bearerToken } from '@quoravel/api';

export interface ApiTokenRow {
  id: number;
  name: string;
  token_hash: string;
  user_id: number;
  expires_at: string | null;
  created_at: string;
}

/** API tokens are stored hashed; the raw token is shown only once. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Requires a valid `Authorization: Bearer <token>` header. */
export const requireToken: Middleware = async (ctx, next) => {
  const raw = bearerToken(ctx);
  if (!raw) throw new UnauthorizedError('Bearer token diperlukan.');

  const db = ctx.container.resolve<Connection>(TOKEN.Database);

  const guard = new TokenGuard(async (token) => {
    const row = await db
      .table<ApiTokenRow>('api_tokens')
      .where('token_hash', hashToken(token))
      .first();
    if (!row) return null;

    const exp = row.expires_at
      ? Math.floor(new Date(row.expires_at).getTime() / 1000)
      : undefined;

    return { sub: String(row.user_id), name: row.name, ...(exp !== undefined ? { exp } : {}) };
  });

  const payload = await guard.fromToken(raw);
  if (!payload || isTokenExpired(payload)) {
    throw new UnauthorizedError('Token tidak valid atau kedaluwarsa.');
  }

  ctx.state.set('auth', payload);
  return next();
};
