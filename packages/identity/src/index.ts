/**
 * @quoravel/identity
 *
 * Identity management: canonical user records, email normalization,
 * linking of external identities and role membership in memory.
 */

export interface ExternalIdentity {
  provider: string;
  subject: string;
}

export interface Identity {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
  externalIds: ExternalIdentity[];
  verified: boolean;
  createdAt: number;
}

export interface CreateIdentityInput {
  email: string;
  displayName?: string;
  roles?: string[];
  verified?: boolean;
  now?: number;
}

/** Trims and lowercases an email, rejecting malformed values. */
export function normalizeEmail(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.indexOf('@');
  if (at <= 0 || at === trimmed.length - 1) throw new Error(`Email tidak valid: ${email}`);
  return trimmed;
}

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createIdentity(input: CreateIdentityInput): Identity {
  return {
    id: randomId(),
    email: normalizeEmail(input.email),
    displayName: input.displayName?.trim() || input.email,
    roles: [...new Set(input.roles ?? [])],
    externalIds: [],
    verified: input.verified ?? false,
    createdAt: input.now ?? Date.now(),
  };
}

function cloneIdentity(identity: Identity): Identity {
  return {
    ...identity,
    roles: [...identity.roles],
    externalIds: identity.externalIds.map((external) => ({ ...external })),
  };
}

export class IdentityStore {
  private readonly byId = new Map<string, Identity>();
  private readonly byEmail = new Map<string, string>();

  add(identity: Identity): void {
    if (!identity.id.trim()) throw new Error('ID identity wajib diisi.');
    const email = normalizeEmail(identity.email);
    if (this.byId.has(identity.id)) throw new Error(`Identity "${identity.id}" sudah terdaftar.`);
    if (this.byEmail.has(email)) throw new Error(`Email "${email}" sudah terdaftar.`);
    const stored = cloneIdentity({ ...identity, email });
    this.byId.set(stored.id, stored);
    this.byEmail.set(email, stored.id);
  }

  get(id: string): Identity | undefined {
    const identity = this.byId.get(id);
    return identity ? cloneIdentity(identity) : undefined;
  }

  findByEmail(email: string): Identity | undefined {
    const id = this.byEmail.get(normalizeEmail(email));
    const identity = id ? this.byId.get(id) : undefined;
    return identity ? cloneIdentity(identity) : undefined;
  }

  findByExternalId(provider: string, subject: string): Identity | undefined {
    const identity = [...this.byId.values()].find((candidate) =>
      candidate.externalIds.some((external) => external.provider === provider && external.subject === subject),
    );
    return identity ? cloneIdentity(identity) : undefined;
  }

  /** Attaches an external identity; linking twice is a no-op. */
  link(id: string, external: ExternalIdentity): Identity {
    const identity = this.require(id);
    if (!external.provider.trim() || !external.subject.trim()) {
      throw new Error('Provider dan subject external identity wajib diisi.');
    }
    const existingOwner = this.findByExternalId(external.provider, external.subject);
    if (existingOwner && existingOwner.id !== id) {
      throw new Error('External identity sudah terhubung ke pengguna lain.');
    }
    const exists = identity.externalIds.some(
      (candidate) => candidate.provider === external.provider && candidate.subject === external.subject,
    );
    return this.update(id, {
      externalIds: exists ? identity.externalIds : [...identity.externalIds, external],
    });
  }

  grantRole(id: string, role: string): Identity {
    const identity = this.require(id);
    return this.update(id, { roles: [...new Set([...identity.roles, role])] });
  }

  revokeRole(id: string, role: string): Identity {
    const identity = this.require(id);
    return this.update(id, { roles: identity.roles.filter((candidate) => candidate !== role) });
  }

  list(): Identity[] {
    return [...this.byId.values()].map(cloneIdentity);
  }

  remove(id: string): boolean {
    const identity = this.byId.get(id);
    if (!identity) return false;
    this.byEmail.delete(identity.email);
    return this.byId.delete(id);
  }

  private require(id: string): Identity {
    const identity = this.byId.get(id);
    if (!identity) throw new Error(`Identity "${id}" tidak ditemukan.`);
    return identity;
  }

  private update(id: string, patch: Partial<Identity>): Identity {
    const current = this.require(id);
    const updated: Identity = {
      id: current.id,
      email: patch.email ?? current.email,
      displayName: patch.displayName ?? current.displayName,
      roles: [...(patch.roles ?? current.roles)],
      externalIds: (patch.externalIds ?? current.externalIds).map((external) => ({ ...external })),
      verified: patch.verified ?? current.verified,
      createdAt: current.createdAt,
    };
    const stored = cloneIdentity(updated);
    this.byId.set(id, stored);
    return cloneIdentity(stored);
  }
}
