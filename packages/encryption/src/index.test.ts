import { describe, expect, it } from 'vitest';
import { constantTimeEqual, decrypt, encrypt, exportKey, generateKey, importKey, randomBytes, sha256 } from './index.js';

describe('Web Crypto helpers', () => {
  it('round-trips AES-GCM ciphertext with an exported/imported key', async () => {
    const generated = await generateKey();
    const raw = await exportKey(generated.key);
    expect(raw).toBe(generated.raw);
    const imported = await importKey(raw);
    const encrypted = await encrypt('private payload', imported);
    expect(encrypted.algorithm).toBe('AES-GCM');
    await expect(decrypt(encrypted, imported)).resolves.toBe('private payload');
    await expect(decrypt(encrypted, await generateKey().then((result) => result.key))).rejects.toThrow();
  });

  it('hashes values and compares bytes', async () => {
    await expect(sha256('abc')).resolves.toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
    expect(constantTimeEqual(new Uint8Array([1]), new Uint8Array([1, 0]))).toBe(false);
  });

  it('returns requested random byte lengths and rejects invalid sizes', () => {
    expect(randomBytes(24)).toHaveLength(24);
    expect(() => randomBytes(0)).toThrow();
    expect(() => randomBytes(1.5)).toThrow();
  });
});
