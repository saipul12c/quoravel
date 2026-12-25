import type { AuthGuardContract, MaybePromise } from '@quoravel/contracts';

/**
 * @quoravel/auth
 *
 * Guard-based authentication: session guards backed by a `UserProvider`,
 * stateless token guards and a multi-guard `AuthManager`. Password hashing
 * and sessions stay in `@quoravel/security`; this package only models
 * identity.
 */

export type { AuthGuardContract, Authenticatable } from '@quoravel/contracts';

export interface UserProvider<TUser = unknown> {
  findById(id: string | number): MaybePromise<TUser | null>;
  validate(credentials: Record<string, unknown>): MaybePromise<TUser | null>;
}

export interface TokenPayload {
  sub: string;
  iat?: number;
  exp?: number;
  [claim: string]: unknown;
}

export type TokenVerifier = (
  token: string,
) => TokenPayload | null | Promise<TokenPayload | null>;

/** Stateful guard with optional credential validation. */
export class Guard<TUser = unknown> implements AuthGuardContract<TUser> {
  private current: TUser | null = null;
  private revision = 0;
  private readonly provider: UserProvider<TUser> | undefined;

  constructor(provider?: UserProvider<TUser>) {
    this.provider = provider;
  }

  check(): boolean {
    return this.current !== null;
  }

  guest(): boolean {
    return this.current === null;
  }

  user(): TUser | null {
    return this.current;
  }

  login(user: TUser): void {
    this.revision++;
    this.current = user;
  }

  logout(): void {
    this.revision++;
    this.current = null;
  }

  /** Validates credentials through the provider and logs the user in. */
  async attempt(credentials: Record<string, unknown>): Promise<TUser | null> {
    if (!this.provider) {
      throw new Error('Guard tanpa UserProvider tidak mendukung attempt().');
    }
    const revision = ++this.revision;
    this.current = null;
    const user = await this.provider.validate(credentials);
    if (revision === this.revision && user !== null) this.current = user;
    return user;
  }

  /** Resolves a user by id and logs it in. */
  async loginUsingId(id: string | number): Promise<TUser | null> {
    if (!this.provider) {
      throw new Error('Guard tanpa UserProvider tidak mendukung loginUsingId().');
    }
    const revision = ++this.revision;
    this.current = null;
    const user = await this.provider.findById(id);
    if (revision === this.revision && user !== null) this.current = user;
    return user;
  }

  setUser(user: TUser | null): void {
    this.revision++;
    this.current = user;
  }
}

/** Stateless guard for bearer tokens verified by a callback. */
export class TokenGuard implements AuthGuardContract<TokenPayload> {
  private current: TokenPayload | null = null;
  private revision = 0;

  constructor(private readonly verify: TokenVerifier) {}

  check(): boolean {
    return this.current !== null;
  }

  guest(): boolean {
    return this.current === null;
  }

  user(): TokenPayload | null {
    return this.current;
  }

  login(user: TokenPayload): void {
    this.revision++;
    this.current = user;
  }

  logout(): void {
    this.revision++;
    this.current = null;
  }

  /** Verifies a raw token and stores the payload when valid. */
  async fromToken(token: string): Promise<TokenPayload | null> {
    const revision = ++this.revision;
    this.current = null;
    const payload = await this.verify(token);
    if (revision === this.revision) this.current = payload;
    return payload;
  }
}

/** Multi-guard facade with a configurable default. */
export class AuthManager<TUser = unknown> {
  private readonly guards = new Map<string, AuthGuardContract<TUser>>();
  private defaultGuard = 'web';

  setDefaultGuard(name: string): this {
    this.defaultGuard = name;
    return this;
  }

  getDefaultGuard(): string {
    return this.defaultGuard;
  }

  extend(name: string, guard: AuthGuardContract<TUser>): this {
    this.guards.set(name, guard);
    return this;
  }

  has(name: string): boolean {
    return this.guards.has(name);
  }

  guard(name?: string): AuthGuardContract<TUser> {
    const key = name ?? this.defaultGuard;
    const guard = this.guards.get(key);
    if (!guard) throw new Error(`Auth guard "${key}" belum terdaftar.`);
    return guard;
  }

  check(name?: string): boolean {
    return this.guard(name).check();
  }

  guest(name?: string): boolean {
    return this.guard(name).guest();
  }

  user(name?: string): TUser | null {
    return this.guard(name).user();
  }

  async logout(name?: string): Promise<void> {
    await this.guard(name).logout();
  }
}

/** Decodes the payload segment of a JWT-like token (no signature check). */
export function decodeTokenPayload(token: string): TokenPayload | null {
  const segment = token.split('.')[1];
  if (!segment) return null;
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const decoded: unknown = JSON.parse(atob(padded));
    if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) return null;

    const payload = decoded as Record<string, unknown>;
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) return null;
    if (payload.exp !== undefined && (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp))) {
      return null;
    }
    if (payload.iat !== undefined && (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat))) {
      return null;
    }

    return payload as unknown as TokenPayload;
  } catch {
    return null;
  }
}

/** Checks the `exp` claim with an optional clock skew in seconds. */
export function isTokenExpired(payload: TokenPayload, skewSeconds = 0, now = Date.now()): boolean {
  if (payload.exp === undefined) return false;
  return payload.exp * 1000 + skewSeconds * 1000 <= now;
}

export interface CreateAuthManagerOptions<TUser> {
  provider?: UserProvider<TUser>;
}

export function createAuthManager<TUser = unknown>(
  options: CreateAuthManagerOptions<TUser> = {},
): AuthManager<TUser> {
  return new AuthManager<TUser>().extend('web', new Guard<TUser>(options.provider));
}
