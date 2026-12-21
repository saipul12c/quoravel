import { randomBytes } from 'node:crypto';
import type { SessionContract, SessionData, SessionStoreContract } from '@quoravel/contracts';
import type { Middleware } from '@quoravel/contracts';
import { parseCookies, serializeCookie } from '@quoravel/http';

export function generateSessionId(): string {
  return randomBytes(32).toString('base64url');
}

/** In-memory session object; persistence is handled by a `SessionStore`. */
export class Session implements SessionContract {
  private values: Record<string, unknown>;
  private previousIds: string[] = [];
  readonly createdAt: number;
  destroyed = false;

  constructor(
    private currentId: string,
    data: SessionData,
  ) {
    this.values = data.values;
    this.createdAt = data.createdAt ?? Date.now();
  }

  get id(): string {
    return this.currentId;
  }

  get<T = unknown>(key: string, fallback?: T): T | undefined {
    const value = this.values[key];
    return value === undefined ? fallback : (value as T);
  }

  set(key: string, value: unknown): void {
    this.values[key] = value;
  }

  has(key: string): boolean {
    return this.values[key] !== undefined;
  }

  forget(key: string): void {
    delete this.values[key];
  }

  all(): Record<string, unknown> {
    return { ...this.values };
  }

  /** Rotates the session id (login/logout) keeping current values. */
  regenerate(): void {
    this.previousIds.push(this.currentId);
    this.currentId = generateSessionId();
  }

  destroy(): void {
    this.destroyed = true;
    this.values = {};
  }

  flashed<T = unknown>(key: string): T | undefined {
    const flash = this.values._flash as Record<string, unknown> | undefined;
    if (!flash || !(key in flash)) return undefined;
    const value = flash[key] as T;
    delete flash[key];
    this.values._flash = flash;
    return value;
  }

  /** One-request value (available after the next redirect). */
  flash(key: string, value: unknown): void {
    const flash = (this.values._flash as Record<string, unknown> | undefined) ?? {};
    flash[key] = value;
    this.values._flash = flash;
  }

  takePreviousIds(): string[] {
    return this.previousIds.splice(0);
  }
}

/** Development/default store; not suitable for multi-instance deployments. */
export class MemorySessionStore implements SessionStoreContract {
  private readonly entries = new Map<string, { data: SessionData; expiresAt: number }>();

  read(id: string): SessionData | null {
    const entry = this.entries.get(id);
    if (!entry) return null;
    if (entry.expiresAt < Date.now()) {
      this.entries.delete(id);
      return null;
    }
    return entry.data;
  }

  write(id: string, data: SessionData, expiresAt: number): void {
    this.entries.set(id, { data, expiresAt });
  }

  destroy(id: string): void {
    this.entries.delete(id);
  }

  prune(now = Date.now()): void {
    for (const [id, entry] of this.entries) {
      if (entry.expiresAt < now) this.entries.delete(id);
    }
  }
}

// ---------------------------------------------------------------------------
// Database-backed store (production) via any ORM-like table source
// ---------------------------------------------------------------------------

export interface SessionQuery {
  where(column: string, value: unknown): SessionQuery;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  insert(values: Record<string, unknown>): Promise<unknown>;
  update(values: Record<string, unknown>): Promise<unknown>;
  delete(): Promise<number>;
}

export interface SessionTableSource {
  table(name: string): SessionQuery;
}

interface SessionRow {
  id: string;
  payload: string;
  expires_at: number | string;
}

/**
 * Session store in the database (ADR-010). Pass an `@quoravel/orm`
 * `Connection` as the table source.
 */
export class DatabaseSessionStore implements SessionStoreContract {
  constructor(
    private readonly db: SessionTableSource,
    private readonly tableName = 'sessions',
  ) {}

  async read(id: string): Promise<SessionData | null> {
    const row = await this.db.table(this.tableName).where('id', id).first<SessionRow>();
    if (!row) return null;
    if (Number(row.expires_at) < Date.now()) {
      await this.destroy(id);
      return null;
    }
    try {
      return JSON.parse(row.payload) as SessionData;
    } catch {
      return null;
    }
  }

  async write(id: string, data: SessionData, expiresAt: number): Promise<void> {
    const payload = JSON.stringify(data);
    const table = (): SessionQuery => this.db.table(this.tableName);
    const existing = await table().where('id', id).first<{ id: string }>();
    if (existing) {
      await table().where('id', id).update({ payload, expires_at: expiresAt });
      return;
    }

    try {
      await table().insert({ id, payload, expires_at: expiresAt });
    } catch (error) {
      // Request lain bisa membuat baris yang sama di antara read dan insert;
      // kalau barisnya memang sudah ada, tulis ulang sebagai update.
      const raced = await table().where('id', id).first<{ id: string }>();
      if (!raced) throw error;
      await table().where('id', id).update({ payload, expires_at: expiresAt });
    }
  }

  async destroy(id: string): Promise<void> {
    await this.db.table(this.tableName).where('id', id).delete();
  }
}

// ---------------------------------------------------------------------------
// Manager & middleware
// ---------------------------------------------------------------------------

export interface SessionManagerOptions {
  cookieName?: string;
  lifetimeSeconds?: number;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
}

/** Starts a session from the cookie, persists it and refreshes the cookie. */
export class SessionManager {
  constructor(
    private readonly store: SessionStoreContract,
    private readonly options: SessionManagerOptions = {},
  ) {}

  private get lifetimeMs(): number {
    return (this.options.lifetimeSeconds ?? 7200) * 1000;
  }

  cookieName(): string {
    if (this.options.cookieName) return this.options.cookieName;
    // __Host- requires Secure, Path=/ and no Domain, so it is production only.
    return this.options.secure ? '__Host-quoravel_session' : 'quoravel_session';
  }

  async start(request: Request): Promise<Session> {
    const cookies = parseCookies(request.headers.get('cookie'));
    const id = cookies[this.cookieName()] ?? cookies['quoravel_session'];

    if (id) {
      const data = await this.store.read(id);
      if (data) return new Session(id, data);
    }

    return new Session(generateSessionId(), {
      values: {},
      createdAt: Date.now(),
      lastActivity: Date.now(),
    });
  }

  /** Persists the session and returns the `Set-Cookie` header value. */
  async commit(session: Session): Promise<string> {
    for (const previous of session.takePreviousIds()) await this.store.destroy(previous);

    const secure = this.options.secure ?? false;
    const sameSite = this.options.sameSite ?? 'Lax';

    if (session.destroyed) {
      await this.store.destroy(session.id);
      return serializeCookie(this.cookieName(), '', {
        maxAge: 0,
        expires: new Date(0),
        httpOnly: true,
        path: '/',
        secure,
        sameSite,
      });
    }

    await this.store.write(
      session.id,
      { values: session.all(), createdAt: session.createdAt, lastActivity: Date.now() },
      Date.now() + this.lifetimeMs,
    );

    return serializeCookie(this.cookieName(), session.id, {
      httpOnly: true,
      path: '/',
      secure,
      sameSite,
      maxAge: Math.floor(this.lifetimeMs / 1000),
    });
  }
}

export function sessionMiddleware(manager: SessionManager): Middleware {
  return async (ctx, next) => {
    const session = await manager.start(ctx.request);
    ctx.session = session;

    const response = await next();
    const cookie = await manager.commit(session);
    response.headers.append('set-cookie', cookie);
    return response;
  };
}
