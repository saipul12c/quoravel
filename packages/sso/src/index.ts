/**
 * @quoravel/sso
 *
 * Single Sign-On primitives: provider registry, domain routing and
 * in-memory session issuing. Storage and network are bring-your-own.
 */

export interface SsoProvider {
  id: string;
  name: string;
  kind: 'saml' | 'oidc' | 'oauth2';
  issuer: string;
  /** Email domains routed to this provider. */
  domains?: string[];
}

export interface SsoIdentity {
  providerId: string;
  subject: string;
  email: string;
  name?: string;
  attributes?: Record<string, string>;
}

export interface SsoSession {
  id: string;
  identity: SsoIdentity;
  createdAt: number;
  expiresAt: number;
}

export interface SsoSessionOptions {
  ttlSeconds?: number;
  now?: number;
}

/** Extracts the lowercased domain part of an email address. */
export function emailDomain(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) throw new Error(`Email tidak valid: ${email}`);
  return email.slice(at + 1).toLowerCase();
}

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export class SsoRegistry {
  private readonly providers = new Map<string, SsoProvider>();
  private readonly sessions = new Map<string, SsoSession>();

  register(provider: SsoProvider): void {
    if (this.providers.has(provider.id)) throw new Error(`Provider SSO "${provider.id}" sudah terdaftar.`);
    this.providers.set(provider.id, provider);
  }

  unregister(providerId: string): boolean {
    return this.providers.delete(providerId);
  }

  get(providerId: string): SsoProvider | undefined {
    return this.providers.get(providerId);
  }

  list(): SsoProvider[] {
    return [...this.providers.values()];
  }

  /** Routes an email to a provider by domain, falling back to a default. */
  resolveByEmail(email: string, defaultProviderId?: string): SsoProvider | undefined {
    const domain = emailDomain(email);
    for (const provider of this.providers.values()) {
      if (provider.domains?.some((candidate) => candidate.toLowerCase() === domain)) return provider;
    }
    return defaultProviderId ? this.providers.get(defaultProviderId) : undefined;
  }

  createSession(identity: SsoIdentity, options: SsoSessionOptions = {}): SsoSession {
    if (!this.providers.has(identity.providerId)) {
      throw new Error(`Provider SSO "${identity.providerId}" belum terdaftar.`);
    }
    const now = options.now ?? Date.now();
    const session: SsoSession = {
      id: randomId(),
      identity,
      createdAt: now,
      expiresAt: now + (options.ttlSeconds ?? 3600) * 1000,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  /** Returns a session when it exists and has not expired. */
  getSession(sessionId: string, now = Date.now()): SsoSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;
    if (session.expiresAt <= now) {
      this.sessions.delete(sessionId);
      return undefined;
    }
    return session;
  }

  revokeSession(sessionId: string): boolean {
    return this.sessions.delete(sessionId);
  }

  /** Removes expired sessions and returns how many were dropped. */
  pruneExpired(now = Date.now()): number {
    let removed = 0;
    for (const [id, session] of this.sessions) {
      if (session.expiresAt <= now) {
        this.sessions.delete(id);
        removed += 1;
      }
    }
    return removed;
  }
}
