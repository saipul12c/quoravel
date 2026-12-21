import { describe, expect, it } from 'vitest';
import { PasswordHasher } from './hash.js';
import type { Argon2Like } from './hash.js';

const hasher = new PasswordHasher({ warnOnFallback: false, autoLoadArgon2: false });

describe('PasswordHasher', () => {
  it('hashes and verifies with the scrypt fallback', async () => {
    const hash = await hasher.hash('rahasia');
    expect(hash).toMatch(/^scrypt\$/);
    expect(await hasher.verify('rahasia', hash)).toBe(true);
    expect(await hasher.verify('salah', hash)).toBe(false);
  });

  it('rejects malformed stored hashes', async () => {
    expect(await hasher.verify('x', 'bukan-hash')).toBe(false);
    expect(await hasher.verify('x', 'scrypt$rusak')).toBe(false);
  });

  it('detects when a rehash is needed', async () => {
    const hash = await hasher.hash('x');
    expect(hasher.needsRehash(hash)).toBe(false);

    const stronger = new PasswordHasher({
      scryptCost: { N: 32768, r: 8, p: 1 },
      warnOnFallback: false,
      autoLoadArgon2: false,
    });
    expect(stronger.needsRehash(hash)).toBe(true);
    expect(await stronger.verify('x', hash)).toBe(true);
    expect(stronger.needsRehash('unknown')).toBe(true);
  });

  it('uses Argon2id when a module is provided', async () => {
    const fake: Argon2Like = {
      hash: async (password) => `$argon2id$fake-${password}`,
      verify: async (hash, password) => hash === `$argon2id$fake-${password}`,
      needsRehash: () => false,
    };
    const withArgon = new PasswordHasher({ argon2: fake });
    expect(withArgon.usesArgon2).toBe(true);

    const hash = await withArgon.hash('pw');
    expect(hash).toBe('$argon2id$fake-pw');
    expect(await withArgon.verify('pw', hash)).toBe(true);
    expect(await hasher.verify('pw', hash)).toBe(false);
    expect(await new PasswordHasher({ autoLoadArgon2: false }).verify('pw', hash)).toBe(false);
  });
});
