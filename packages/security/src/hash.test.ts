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

  it('verifies old hashes and returns a replacement when policy is stronger', async () => {
    const legacy = new PasswordHasher({ scryptCost: { N: 16384, r: 8, p: 1 }, warnOnFallback: false, autoLoadArgon2: false });
    const stored = await legacy.hash('correct horse');
    const current = new PasswordHasher({ scryptCost: { N: 32768, r: 8, p: 1 }, warnOnFallback: false, autoLoadArgon2: false });
    await expect(current.verifyAndRehash('wrong', stored)).resolves.toEqual({ valid: false });
    const result = await current.verifyAndRehash('correct horse', stored);
    expect(result.valid).toBe(true);
    expect(result.replacement).toMatch(/^scrypt\$32768\$/);
    expect(await current.verify('correct horse', result.replacement!)).toBe(true);
  });

  it('upgrades a valid scrypt hash to Argon2id when Argon2id is available', async () => {
    const stored = await hasher.hash('password');
    const fake: Argon2Like = {
      hash: async () => '$argon2id$upgraded',
      verify: async (hash, password) => hash === stored && password === 'password',
      needsRehash: () => false,
    };
    const current = new PasswordHasher({ argon2: fake });
    const result = await current.verifyAndRehash('password', stored);
    expect(result).toEqual({ valid: true, replacement: '$argon2id$upgraded' });
  });

  it('rejects scrypt hashes with unsafe parameters', async () => {
    expect(await hasher.verify('pw', 'scrypt$1073741824$8$1$c2FsdA$aGFzaA')).toBe(false);
  });

  it('does not replace hashes that already match the current policy', async () => {
    const stored = await hasher.hash('correct');
    await expect(hasher.verifyAndRehash('correct', stored)).resolves.toEqual({ valid: true });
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
