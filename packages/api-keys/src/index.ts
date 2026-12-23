/**
 * @quoravel/api-keys
 *
 * API key lifecycle: issue, verify and revoke hashed keys.
 * Only the SHA-256 hash is stored; the plaintext key is returned once.
 */

export interface ApiKeyScope {
  resource: string;
  actions: string[];
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  hash: string;
  scopes: ApiKeyScope[];
  createdAt: number;
  expiresAt: number | null;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

export interface IssueApiKeyInput {
  name: string;
  scopes?: ApiKeyScope[];
  ttlSeconds?: number;
  now?: number;
}

export interface IssuedApiKey {
  record: ApiKeyRecord;
  /** Plaintext key; show it once and never store it. */
  key: string;
}

export type VerifyApiKeyResult =
  | { valid: true; record: ApiKeyRecord }
  | { valid: false; reason: 'unknown' | 'revoked' | 'expired' | 'scope' };

const KEY_PREFIX = 'qk';

function cloneRecord(record: ApiKeyRecord): ApiKeyRecord {
  return {
    ...record,
    scopes: record.scopes.map((scope) => ({ resource: scope.resource, actions: [...scope.actions] })),
  };
}

function validateScopes(scopes: readonly ApiKeyScope[]): void {
  for (const scope of scopes) {
    if (!scope || typeof scope.resource !== 'string' || !scope.resource.trim()) {
      throw new Error('Resource scope API key tidak boleh kosong.');
    }
    if (!Array.isArray(scope.actions) || scope.actions.length === 0 ||
      scope.actions.some((action) => typeof action !== 'string' || !action.trim())) {
      throw new Error('Setiap scope API key harus memiliki minimal satu action yang valid.');
    }
  }
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

export async function hashApiKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return toHex(new Uint8Array(digest));
}

function hasScope(record: ApiKeyRecord, required: ApiKeyScope): boolean {
  return record.scopes.some(
    (scope) =>
      scope.resource === required.resource &&
      required.actions.every((action) => scope.actions.includes(action)),
  );
}

export class ApiKeyManager {
  private readonly byHash = new Map<string, ApiKeyRecord>();
  private readonly byId = new Map<string, ApiKeyRecord>();

  async issue(input: IssueApiKeyInput): Promise<IssuedApiKey> {
    const now = input.now ?? Date.now();
    if (typeof input.name !== 'string' || !input.name.trim()) {
      throw new Error('Nama API key tidak boleh kosong.');
    }
    if (input.ttlSeconds !== undefined && (!Number.isFinite(input.ttlSeconds) || input.ttlSeconds <= 0)) {
      throw new Error('TTL API key harus berupa angka positif yang finite.');
    }
    const scopes = input.scopes ?? [];
    validateScopes(scopes);
    const id = toHex(randomBytes(8));
    const prefix = toHex(randomBytes(4));
    const key = `${KEY_PREFIX}_${prefix}_${toHex(randomBytes(24))}`;
    const record: ApiKeyRecord = {
      id,
      name: input.name.trim(),
      prefix,
      hash: await hashApiKey(key),
      scopes: scopes.map((scope) => ({ resource: scope.resource, actions: [...scope.actions] })),
      createdAt: now,
      expiresAt: input.ttlSeconds === undefined ? null : now + input.ttlSeconds * 1000,
      lastUsedAt: null,
      revokedAt: null,
    };
    this.byHash.set(record.hash, record);
    this.byId.set(record.id, record);
    return { record: cloneRecord(record), key };
  }

  async verify(key: string, required?: ApiKeyScope, now = Date.now()): Promise<VerifyApiKeyResult> {
    const record = this.byHash.get(await hashApiKey(key));
    if (!record) return { valid: false, reason: 'unknown' };
    if (record.revokedAt !== null) return { valid: false, reason: 'revoked' };
    if (record.expiresAt !== null && record.expiresAt <= now) return { valid: false, reason: 'expired' };
    if (required && !hasScope(record, required)) return { valid: false, reason: 'scope' };
    const used: ApiKeyRecord = { ...record, lastUsedAt: now };
    this.byHash.set(used.hash, used);
    this.byId.set(used.id, used);
    return { valid: true, record: cloneRecord(used) };
  }

  revoke(id: string, now = Date.now()): boolean {
    const record = this.byId.get(id);
    if (!record || record.revokedAt !== null) return false;
    const revoked: ApiKeyRecord = { ...record, revokedAt: now };
    this.byId.set(id, revoked);
    this.byHash.set(revoked.hash, revoked);
    return true;
  }

  list(): ApiKeyRecord[] {
    return [...this.byId.values()].map(cloneRecord);
  }
}
