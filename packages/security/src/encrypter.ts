import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export type EncryptionKey = string | Buffer;

function normalizeKey(key: EncryptionKey): Buffer {
  if (Buffer.isBuffer(key)) {
    if (key.length !== 32) throw new Error('Kunci enkripsi harus 32 byte.');
    return key;
  }
  if (/^[0-9a-f]{64}$/i.test(key)) return Buffer.from(key, 'hex');

  const base64 = Buffer.from(key, 'base64');
  if (base64.length === 32) return base64;

  const raw = Buffer.from(key, 'utf8');
  if (raw.length === 32) return raw;
  throw new Error('APP_KEY harus 32 byte (base64, hex, atau 32 karakter UTF-8).');
}

/**
 * AES-256-GCM authenticated encryption. The active key encrypts; previous
 * keys are tried on decrypt to support rotation (`APP_PREVIOUS_KEYS`).
 */
export class Encrypter {
  private readonly keys: Buffer[];

  constructor(key: EncryptionKey, previousKeys: EncryptionKey[] = []) {
    this.keys = [normalizeKey(key), ...previousKeys.map(normalizeKey)];
  }

  encrypt(value: unknown): string {
    const key = this.keys[0]!;
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
  }

  decrypt<T = unknown>(payload: string): T {
    const [version, ivPart, tagPart, dataPart] = payload.split('.');
    if (version !== 'v1' || !ivPart || !tagPart || !dataPart) {
      throw new Error('Payload terenkripsi tidak valid.');
    }

    for (const key of this.keys) {
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64url'));
        decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
        const decrypted = Buffer.concat([
          decipher.update(Buffer.from(dataPart, 'base64url')),
          decipher.final(),
        ]);
        return JSON.parse(decrypted.toString('utf8')) as T;
      } catch {
        // try the next (older) key
      }
    }

    throw new Error('Gagal mendekripsi payload: kunci tidak cocok atau data rusak.');
  }
}
