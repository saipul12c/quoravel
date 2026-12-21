import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Middleware, SessionContract } from '@quoravel/contracts';
import { SecurityException } from '@quoravel/core';

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface CsrfOptions {
  headerName?: string;
  fieldName?: string;
}

/**
 * Double-check token bound to the session: generated per session, sent via
 * `X-CSRF-Token` (or a `_token` body field) and rotated on login/logout.
 */
export class CsrfManager {
  readonly headerName: string;
  readonly fieldName: string;

  constructor(options: CsrfOptions = {}) {
    this.headerName = options.headerName ?? 'x-csrf-token';
    this.fieldName = options.fieldName ?? '_token';
  }

  token(session: SessionContract): string {
    const existing = session.get<string>('_csrf');
    if (existing) return existing;
    const token = randomBytes(32).toString('base64url');
    session.set('_csrf', token);
    return token;
  }

  validate(session: SessionContract, token: string): boolean {
    const expected = session.get<string>('_csrf');
    if (!expected) return false;
    const a = Buffer.from(expected);
    const b = Buffer.from(token);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  rotate(session: SessionContract): string {
    const token = randomBytes(32).toString('base64url');
    session.set('_csrf', token);
    return token;
  }
}

/** Rejects state-changing requests without a valid CSRF token (403). */
export function csrfMiddleware(manager: CsrfManager = new CsrfManager()): Middleware {
  return async (ctx, next) => {
    const method = ctx.request.method.toUpperCase();

    if (MUTATION_METHODS.has(method)) {
      if (!ctx.session) {
        throw new SecurityException(
          'CSRF_TOKEN_MISMATCH',
          'Session harus di-resolve sebelum validasi CSRF.',
        );
      }

      let token = ctx.request.headers.get(manager.headerName) ?? undefined;

      if (!token) {
        try {
          const input = await ctx.input<Record<string, unknown>>();
          const field = input?.[manager.fieldName];
          if (typeof field === 'string') token = field;
        } catch {
          // Body parsing errors are reported by the handler/middleware chain.
        }
      }

      if (!token || !manager.validate(ctx.session, token)) {
        throw new SecurityException('CSRF_TOKEN_MISMATCH', 'Token CSRF tidak valid atau kedaluwarsa.');
      }
    }

    return next();
  };
}
