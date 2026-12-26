import { createHash, randomBytes } from 'node:crypto';
import type {
  SessionContract,
  SessionData,
  SessionStoreContract,
  Middleware,
} from '@quoravel/contracts';
import { parseCookies, serializeCookie } from '@quoravel/http';

export function generateSessionId(): string {
  return randomBytes(32).toString('base64url');
}

export class Session implements SessionContract {
  private values: Record<string, unknown>;
  private previousIds: string[] = [];
  readonly createdAt: number;
  destroyed = false;

  constructor(
    private currentId: string,
    data: SessionData,
  ) {
    const source = data.values && typeof data.values === 'object' && !Array.isArray(data.values)
      ? data.values
      : {};
    this.values = Object.assign(Object.create(null) as Record<string, unknown>, source);
    this.createdAt = data.createdAt ?? Date.now();
  }

  get id(): string {
    return this.currentId;
  }

  get<T = unknown>(key: string, fallback?: T): T | undefined {
    if (!Object.hasOwn(this.values, key)) return fallback;
    const value = this.values[key];
    return value === undefined ? fallback : (value as T);
  }

  set(key: string, value: unknown): void {
    this.values[key] = value;
  }

  has(key: string): boolean {
    return Object.hasOwn(this.values, key) && this.values[key] !== undefined;
  }

  forget(key: string): void {
    delete this.values[key];
  }

  all(): Record<string, unknown> {
    return { ...this.values };
  }

  
  regenerate(): void {
    this.previousIds.push(this.currentId);
    this.currentId = generateSessionId();
  }

  destroy(): void {
    this.destroyed = true;
    this.values = Object.create(null) as Record<string, unknown>;
  }

  flashed<T = unknown>(key: string): T | undefined {
    const storedFlash = this.values._flash;
    if (!storedFlash || typeof storedFlash !== 'object' || Array.isArray(storedFlash)) {
      return undefined;
    }
    const flash = storedFlash as Record<string, unknown>;

    if (!Object.hasOwn(flash, key)) {
      return undefined;
    }

    const value = flash[key] as T;

    delete flash[key];

    this.values._flash = flash;

    return value;
  }

  flash(key: string, value: unknown): void {
    const current = this.values._flash;
    const flash = Object.assign(
      Object.create(null) as Record<string, unknown>,
      current && typeof current === 'object' && !Array.isArray(current)
        ? current as Record<string, unknown>
        : {},
    );

    flash[key] = value;
    this.values._flash = flash;
  }

  takePreviousIds(): string[] {
    return this.previousIds.splice(0);
  }

  /** IDs awaiting deletion; retained until each store deletion succeeds. */
  previousIdsToDestroy(): string[] {
    return [...this.previousIds];
  }

  acknowledgePreviousId(id: string): void {
    const index = this.previousIds.indexOf(id);
    if (index !== -1) this.previousIds.splice(index, 1);
  }
}

export class MemorySessionStore implements SessionStoreContract {
  private readonly entries = new Map<
    string,
    {
      data: SessionData;
      expiresAt: number;
    }
  >();

  read(id: string): SessionData | null {
    const entry = this.entries.get(id);

    if (!entry) {
      return null;
    }

    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(id);
      return null;
    }

    return entry.data;
  }

  write(
    id: string,
    data: SessionData,
    expiresAt: number,
  ): void {
    this.entries.set(id, {
      data,
      expiresAt,
    });
  }

  destroy(id: string): void {
    this.entries.delete(id);
  }

  prune(now = Date.now()): void {
    for (const [id, entry] of this.entries) {
      if (entry.expiresAt <= now) {
        this.entries.delete(id);
      }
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

export class DatabaseSessionStore implements SessionStoreContract {
  constructor(
    private readonly db: SessionTableSource,
    private readonly tableName = 'sessions',
  ) {}

  /** Store a one-way digest so a database read cannot reveal bearer cookie IDs. */
  private storageKey(id: string): string {
    return createHash('sha256').update(id, 'utf8').digest('hex');
  }

  async read(id: string): Promise<SessionData | null> {
    const key = this.storageKey(id);
    const row = await this.db
      .table(this.tableName)
      .where('id', key)
      .first<SessionRow>();

    if (!row) {
      return null;
    }

    const expiresAt = Number(row.expires_at);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      await this.destroy(id);
      return null;
    }

    try {
      const data: unknown = JSON.parse(row.payload);
      if (data === null || typeof data !== 'object' || Array.isArray(data)) {
        await this.destroy(id);
        return null;
      }

      const candidate = data as Record<string, unknown>;
      if (
        candidate.values === null ||
        typeof candidate.values !== 'object' ||
        Array.isArray(candidate.values) ||
        typeof candidate.createdAt !== 'number' ||
        !Number.isFinite(candidate.createdAt) ||
        typeof candidate.lastActivity !== 'number' ||
        !Number.isFinite(candidate.lastActivity)
      ) {
        await this.destroy(id);
        return null;
      }

      return candidate as unknown as SessionData;
    } catch (error) {
      if (error instanceof SyntaxError) {
        await this.destroy(id);
        return null;
      }
      throw error;
    }
  }

  async write(
    id: string,
    data: SessionData,
    expiresAt: number,
  ): Promise<void> {
    const payload = JSON.stringify(data);
    const key = this.storageKey(id);

    const table = (): SessionQuery => this.db.table(this.tableName);

    const existing = await table()
      .where('id', key)
      .first<{ id: string }>();

    if (existing) {
      await table()
        .where('id', key)
        .update({
          payload,
          expires_at: expiresAt,
        });

      return;
    }

    try {
      await table().insert({
        id: key,
        payload,
        expires_at: expiresAt,
      });
    } catch (error) {
      let raced: { id: string } | null;
      try {
        raced = await table()
          .where('id', key)
          .first<{ id: string }>();
      } catch {
        // Preserve the original insert failure if the race check is unavailable.
        throw error;
      }

      if (!raced) {
        throw error;
      }

      await table()
        .where('id', key)
        .update({
          payload,
          expires_at: expiresAt,
        });
    }
  }

  async destroy(id: string): Promise<void> {
    await this.db
      .table(this.tableName)
      .where('id', this.storageKey(id))
      .delete();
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

export class SessionManager {
  constructor(
    private readonly store: SessionStoreContract,
    private readonly options: SessionManagerOptions = {},
  ) {}

  private get lifetimeMs(): number {
    const seconds = this.options.lifetimeSeconds ?? 7200;
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 31_536_000) {
      throw new RangeError('Masa hidup session harus 1-31536000 detik.');
    }
    return seconds * 1000;
  }

  cookieName(): string {
    if (this.options.cookieName) {
      return this.options.cookieName;
    }


    return this.options.secure
      ? '__Host-quoravel_session'
      : 'quoravel_session';
  }

  async start(request: Request): Promise<Session> {
    const cookies = parseCookies(
      request.headers.get('cookie'),
    );

    const id = cookies[this.cookieName()];

    if (id) {
      const data = await this.store.read(id);

      if (data) {
        return new Session(id, data);
      }
    }

    return new Session(generateSessionId(), {
      values: {},
      createdAt: Date.now(),
      lastActivity: Date.now(),
    });
  }

  async commit(session: Session): Promise<string> {
    const secure = this.options.secure ?? false;
    const sameSite = this.options.sameSite ?? 'Lax';

    if (session.destroyed) {
      for (const previous of session.previousIdsToDestroy()) {
        await this.store.destroy(previous);
        session.acknowledgePreviousId(previous);
      }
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

    // Persist the replacement before deleting the previous ID. If the write
    // fails, the existing session remains usable and the rotation can retry.
    await this.store.write(
      session.id,
      {
        values: session.all(),
        createdAt: session.createdAt,
        lastActivity: Date.now(),
      },
      Date.now() + this.lifetimeMs,
    );

    for (const previous of session.previousIdsToDestroy()) {
      await this.store.destroy(previous);
      // Acknowledge only after durable deletion so a failed commit can retry.
      session.acknowledgePreviousId(previous);
    }

    return serializeCookie(
      this.cookieName(),
      session.id,
      {
        httpOnly: true,
        path: '/',
        secure,
        sameSite,
        maxAge: Math.floor(this.lifetimeMs / 1000),
      },
    );
  }
}

export function sessionMiddleware(
  manager: SessionManager,
): Middleware {
  return async (ctx, next) => {
    const session = await manager.start(ctx.request);

    ctx.session = session;

    const response = await next();

    const cookie = await manager.commit(session);

    response.headers.append('set-cookie', cookie);

    return response;
  };
}