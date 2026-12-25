import type { Middleware, SessionContract } from '@quoravel/contracts';
import { UnauthorizedError } from '@quoravel/core';

export interface AuthUserBase {
  id?: string | number;
  getAuthId?(): string | number;
}

export interface UserProvider<TUser> {
  findById(id: string | number): TUser | null | Promise<TUser | null>;
}

/**
 * Basic session-backed auth guard. Role/policy authorization is deferred to
 * v0.2.0 (PRD OQ-12 scope).
 */
export class AuthManager<TUser extends AuthUserBase = AuthUserBase> {
  private cached: TUser | null | undefined;
  private revision = 0;

  constructor(
    private readonly session: SessionContract,
    private readonly provider: UserProvider<TUser>,
  ) {}

  check(): boolean {
    if (!this.session.has('auth_id')) return false;
    // Setelah user() dipanggil dan pengguna tidak ditemukan, jangan klaim login.
    return this.cached !== null;
  }

  guest(): boolean {
    return !this.check();
  }

  async user(): Promise<TUser | null> {
    if (this.cached !== undefined) return this.cached;

    const id = this.session.get<string | number>('auth_id');
    if (id === undefined) {
      this.cached = null;
      return null;
    }

    const revision = ++this.revision;
    const user = await this.provider.findById(id);
    if (revision !== this.revision) return this.cached ?? null;
    this.cached = user;
    return user;
  }

  /** Logs in a user: rotates the session id and drops the old CSRF token. */
  async login(user: TUser): Promise<void> {
    const id = user.getAuthId?.() ?? user.id;
    if (id === undefined) throw new Error('User harus memiliki id atau getAuthId().');

    this.revision++;
    this.session.regenerate();
    this.session.set('auth_id', id);
    this.session.forget('_csrf');
    this.cached = user;
  }

  async logout(): Promise<void> {
    this.revision++;
    this.session.forget('auth_id');
    this.session.forget('_csrf');
    this.session.regenerate();
    this.cached = null;
  }
}

/** Middleware that requires an authenticated session (401 otherwise). */
export function requireAuth(): Middleware {
  return async (ctx, next) => {
    if (!ctx.session?.has('auth_id')) throw new UnauthorizedError();
    return next();
  };
}
