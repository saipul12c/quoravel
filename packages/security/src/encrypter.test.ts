import { describe, expect, it } from 'vitest';
import { Encrypter } from './encrypter.js';

const key = Buffer.alloc(32, 7).toString('base64');

describe('Encrypter', () => {
  it('roundtrips structured values', () => {
    const encrypter = new Encrypter(key);
    const payload = encrypter.encrypt({ a: 1, b: ['x'], nested: { ok: true } });
    expect(payload).not.toContain('"a"');
    expect(encrypter.decrypt(payload)).toEqual({ a: 1, b: ['x'], nested: { ok: true } });
  });

  it('produces a unique ciphertext per call (random IV)', () => {
    const encrypter = new Encrypter(key);
    expect(encrypter.encrypt('same')).not.toBe(encrypter.encrypt('same'));
  });

  it('rejects tampered payloads', () => {
    const encrypter = new Encrypter(key);
    const parts = encrypter.encrypt('hello').split('.');
    parts[2] = `${parts[2]![0] === 'A' ? 'B' : 'A'}${parts[2]!.slice(1)}`;
    expect(() => encrypter.decrypt(parts.join('.'))).toThrow();
    expect(() => encrypter.decrypt('not-valid')).toThrow(/tidak valid/);
  });

  it('decrypts with previous keys during rotation', () => {
    const oldKey = Buffer.alloc(32, 1).toString('base64');
    const newKey = Buffer.alloc(32, 2).toString('base64');
    const payload = new Encrypter(oldKey).encrypt({ userId: 1 });

    expect(new Encrypter(newKey, [oldKey]).decrypt(payload)).toEqual({ userId: 1 });
    expect(() => new Encrypter(newKey).decrypt(payload)).toThrow(/kunci/);
  });

  it('validates key length', () => {
    expect(() => new Encrypter('short')).toThrow(/32 byte/);
    expect(() => new Encrypter(Buffer.alloc(16))).toThrow(/32 byte/);
    expect(new Encrypter(Buffer.alloc(32, 3)).encrypt('ok')).toContain('v1.');
  });
});
