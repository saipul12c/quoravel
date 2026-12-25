/**
 * @quoravel/secrets
 *
 * Secret management: versioned in-memory storage, AES-GCM encryption
 * via Web Crypto and `secret://` reference parsing.
 */

export interface SecretVersion {
  version: number;
  value: string;
  createdAt: number;
}

export interface SecretRecord {
  name: string;
  currentVersion: number;
  versions: SecretVersion[];
  createdAt: number;
  updatedAt: number;
}

export interface EncryptedSecret {
  iv: string;
  ciphertext: string;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export interface SecretReference {
  name: string;
  version?: number;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - (normalized.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function deriveKey(keyMaterial: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(keyMaterial));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** Encrypts a plaintext secret with AES-256-GCM and a random IV. */
export async function encryptSecret(plaintext: string, keyMaterial: string): Promise<EncryptedSecret> {
  const key = await deriveKey(keyMaterial);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext),
  );
  return { iv: toBase64Url(iv), ciphertext: toBase64Url(new Uint8Array(ciphertext)) };
}

export async function decryptSecret(secret: EncryptedSecret, keyMaterial: string): Promise<string> {
  const key = await deriveKey(keyMaterial);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(fromBase64Url(secret.iv)) },
    key,
    toArrayBuffer(fromBase64Url(secret.ciphertext)),
  );
  return new TextDecoder().decode(plaintext);
}

/** Parses `secret://name/path?version=2` into a lookup descriptor. */
export function parseSecretReference(reference: string): SecretReference {
  const url = new URL(reference);
  if (url.protocol !== 'secret:') throw new Error(`Referensi harus memakai skema secret://: ${reference}`);
  const name = `${url.hostname}${url.pathname}`.replace(/^\/+|\/+$/g, '');
  if (!name) throw new Error('Nama secret tidak boleh kosong.');
  const version = url.searchParams.get('version');
  if (version === null) return { name };
  const parsed = Number.parseInt(version, 10);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`Versi tidak valid: ${version}`);
  return { name, version: parsed };
}

export class SecretStore {
  private readonly records = new Map<string, SecretRecord>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** Stores a new version of a secret and returns it. */
  set(name: string, value: string): SecretVersion {
    if (!name.trim()) throw new Error('Nama secret tidak boleh kosong.');
    const timestamp = this.now();
    const record: SecretRecord = this.records.get(name) ?? {
      name,
      currentVersion: 0,
      versions: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const entry: SecretVersion = {
      version: (record.versions.at(-1)?.version ?? 0) + 1,
      value,
      createdAt: timestamp,
    };
    record.versions.push(entry);
    record.currentVersion = entry.version;
    record.updatedAt = timestamp;
    this.records.set(name, record);
    return { ...entry };
  }

  /** Reads the current or a specific version. */
  get(name: string, version?: number): string | undefined {
    const record = this.records.get(name);
    const wanted = version ?? record?.currentVersion;
    return record?.versions.find((entry) => entry.version === wanted)?.value;
  }

  delete(name: string): boolean {
    return this.records.delete(name);
  }

  list(): SecretRecord[] {
    return [...this.records.values()].map((record) => ({
      ...record,
      versions: record.versions.map((version) => ({ ...version })),
    }));
  }
}
