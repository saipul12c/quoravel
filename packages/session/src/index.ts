/**
 * @quoravel/session
 *
 * Framework-agnostic session management with pluggable storage.
 * Ships an in-memory store; implement `SessionStore` for production.
 */

export type SessionData = Record<string, unknown>;

export interface Session {
  id: string;
  data: SessionData;
  flashes: Record<string, unknown[]>;
  createdAt: number;
  lastAccessedAt: number;
  expiresAt: number;
}

export interface SessionStore {
  get(id: string): Promise<Session | undefined>;
  set(session: Session): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface SessionOptions {
  /** Session lifetime in milliseconds. Default 2 hours. */
  ttl?: number;
  /** Injectable clock, mainly for tests. */
  now?: () => number;
  /** Injectable id generator, mainly for tests. */
  generateId?: () => string;
}

function defaultId(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto?.randomUUID) return webCrypto.randomUUID();
  if (!webCrypto?.getRandomValues) {
    throw new Error('Session ID membutuhkan sumber acak kriptografis yang aman.');
  }
  const bytes = webCrypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function cloneSession(session: Session): Session {
  const flashes: Record<string, unknown[]> = {};
  for (const [key, values] of Object.entries(session.flashes)) flashes[key] = [...values];
  return { ...session, data: { ...session.data }, flashes };
}

export class MemorySessionStore implements SessionStore {
  private readonly sessions = new Map<string, Session>();

  async get(id: string): Promise<Session | undefined> {
    const session = this.sessions.get(id);
    return session ? cloneSession(session) : undefined;
  }

  async set(session: Session): Promise<void> {
    this.sessions.set(session.id, cloneSession(session));
  }

  async delete(id: string): Promise<void> {
    this.sessions.delete(id);
  }
}

export class SessionManager {
  private readonly ttl: number;
  private readonly now: () => number;
  private readonly generateId: () => string;

  constructor(private readonly store: SessionStore, options: SessionOptions = {}) {
    this.ttl = options.ttl ?? 2 * 60 * 60 * 1000;
    this.now = options.now ?? Date.now;
    this.generateId = options.generateId ?? defaultId;
  }

  async create(data: SessionData = {}): Promise<Session> {
    const timestamp = this.now();
    const session: Session = {
      id: this.generateId(),
      data,
      flashes: {},
      createdAt: timestamp,
      lastAccessedAt: timestamp,
      expiresAt: timestamp + this.ttl,
    };
    await this.store.set(session);
    return session;
  }

  /** Loads a session and slides its expiry; expired sessions are destroyed. */
  async load(id: string): Promise<Session | undefined> {
    const session = await this.store.get(id);
    if (!session) return undefined;
    const timestamp = this.now();
    if (session.expiresAt <= timestamp) {
      await this.store.delete(id);
      return undefined;
    }
    session.lastAccessedAt = timestamp;
    session.expiresAt = timestamp + this.ttl;
    await this.store.set(session);
    return session;
  }

  async destroy(id: string): Promise<void> {
    await this.store.delete(id);
  }

  /** Rotates the id while keeping data; use after login (session fixation). */
  async regenerate(session: Session): Promise<Session> {
    await this.store.delete(session.id);
    return this.create(session.data);
  }

  async flash(session: Session, key: string, value: unknown): Promise<void> {
    const values = session.flashes[key] ?? [];
    values.push(value);
    session.flashes[key] = values;
    await this.store.set(session);
  }

  /** Reads and clears every flash value stored under `key`. */
  async takeFlash(session: Session, key: string): Promise<unknown[]> {
    const values = session.flashes[key] ?? [];
    delete session.flashes[key];
    await this.store.set(session);
    return values;
  }
}
