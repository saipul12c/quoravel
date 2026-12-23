import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options?: { N?: number; r?: number; p?: number; maxmem?: number },
) => Promise<Buffer>;

export interface Argon2Like {
  hash(password: string, options?: Record<string, unknown>): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
  needsRehash?(hash: string, options?: Record<string, unknown>): boolean;
}

export interface PasswordHasherOptions {
  /** Inject an installed `argon2` module to use Argon2id (recommended). */
  argon2?: Argon2Like;
  /** Try to import the optional `argon2` peer at runtime (default true). */
  autoLoadArgon2?: boolean;
  scryptCost?: { N: number; r: number; p: number };
  warnOnFallback?: boolean;
}

const DEFAULT_SCRYPT = { N: 16384, r: 8, p: 1 };
const MAX_SCRYPT_MEMORY = 128 * 1024 * 1024;

function scryptOptions(N: number, r: number, p: number) {
  if (
    !Number.isSafeInteger(N) ||
    N < 2 ||
    (N & (N - 1)) !== 0 ||
    N > 131072 ||
    !Number.isSafeInteger(r) ||
    r < 1 ||
    r > 8 ||
    !Number.isSafeInteger(p) ||
    p < 1 ||
    p > 4
  ) {
    throw new Error('Invalid scrypt parameters');
  }

  const requiredMemory = 128 * N * r + 1024 * 1024;
  if (requiredMemory > MAX_SCRYPT_MEMORY) {
    throw new Error('scrypt parameters exceed the configured memory limit');
  }

  return { N, r, p, maxmem: Math.max(32 * 1024 * 1024, requiredMemory) };
}
let warnedFallback = false;

/**
 * Password hashing with Argon2id when the optional native `argon2` module is
 * available, and a clearly-flagged scrypt fallback otherwise.
 */
export class PasswordHasher {
  private readonly argon2: Argon2Like | undefined;
  private readonly autoLoad: boolean;
  private readonly cost: { N: number; r: number; p: number };
  private readonly warn: boolean;
  private argon2Promise: Promise<Argon2Like | null> | undefined;

  constructor(options: PasswordHasherOptions = {}) {
    this.argon2 = options.argon2;
    this.autoLoad = options.autoLoadArgon2 ?? true;
    this.cost = options.scryptCost ?? DEFAULT_SCRYPT;
    this.warn = options.warnOnFallback ?? true;
  }

  get usesArgon2(): boolean {
    return this.argon2 !== undefined;
  }

  private async argon2Module(): Promise<Argon2Like | null> {
    if (this.argon2) return this.argon2;
    if (!this.autoLoad) return null;

    this.argon2Promise ??= (async () => {
      try {
        // Variable specifier: resolved at runtime only when the peer is installed.
        const specifier = 'argon2';
        return (await import(specifier)) as Argon2Like;
      } catch {
        return null;
      }
    })();
    return this.argon2Promise;
  }

  async hash(password: string): Promise<string> {
    const argon2 = await this.argon2Module();
    if (argon2) {
      const hash = await argon2.hash(password, { type: 2 /* argon2id */ });
      return hash.startsWith('$argon2') ? hash : `$argon2id$${hash}`;
    }

    if (this.warn && !warnedFallback) {
      warnedFallback = true;
      console.warn(
        '[quoravel/security] Modul "argon2" tidak tersedia; memakai fallback scrypt. ' +
          'Untuk produksi pasang "argon2" agar Argon2id digunakan.',
      );
    }

    const salt = randomBytes(16);
    const { N, r, p } = this.cost;
    const derived = await scrypt(password, salt, 64, scryptOptions(N, r, p));
    return `scrypt$${N}$${r}$${p}$${salt.toString('base64url')}$${derived.toString('base64url')}`;
  }

  async verify(password: string, stored: string): Promise<boolean> {
    if (stored.startsWith('$argon2')) {
      const argon2 = await this.argon2Module();
      if (!argon2) return false;
      try {
        return await argon2.verify(stored, password);
      } catch {
        return false;
      }
    }

    if (stored.startsWith('scrypt$')) {
      const [, n, r, p, saltPart, hashPart] = stored.split('$');
      if (!n || !r || !p || !saltPart || !hashPart) return false;
      const expected = Buffer.from(hashPart, 'base64url');
      try {
        const derived = await scrypt(
          password,
          Buffer.from(saltPart, 'base64url'),
          expected.length,
          scryptOptions(Number(n), Number(r), Number(p)),
        );
        return expected.length === derived.length && timingSafeEqual(expected, derived);
      } catch {
        return false;
      }
    }

    return false;
  }

  /**
   * Verifies a password and returns a replacement hash when the stored hash
   * no longer matches the configured hashing policy. This also upgrades valid
   * scrypt hashes to Argon2id when the Argon2 module becomes available.
   */
  async verifyAndRehash(
    password: string,
    stored: string,
  ): Promise<{ valid: boolean; replacement?: string }> {
    const valid = await this.verify(password, stored);
    if (!valid) return { valid: false };

    const argon2 = await this.argon2Module();
    const rehash = stored.startsWith('$argon2')
      ? (argon2?.needsRehash?.(stored) ?? false)
      : Boolean(argon2) || this.needsRehash(stored);

    if (!rehash) return { valid: true };
    return { valid: true, replacement: await this.hash(password) };
  }

  needsRehash(stored: string): boolean {
    if (stored.startsWith('$argon2')) {
      return this.argon2?.needsRehash?.(stored) ?? false;
    }
    if (!stored.startsWith('scrypt$')) return true;
    // When Argon2id is explicitly configured, legacy scrypt hashes should
    // migrate on the next successful authentication.
    if (this.argon2) return true;
    const [, n, r, p] = stored.split('$');
    return (
      Number(n) !== this.cost.N || Number(r) !== this.cost.r || Number(p) !== this.cost.p
    );
  }
}
