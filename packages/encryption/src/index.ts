/**
 * @quoravel/encryption
 *
 * Helper berbasis Web Crypto: enkripsi AES-GCM, hash SHA-256, byte acak,
 * dan perbandingan waktu konstan. Berjalan di Node 20+ dan browser modern.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const IV_LENGTH = 12;

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export interface EncryptedPayload {
  readonly algorithm: 'AES-GCM';
  /** Base64 IV 12 byte. */
  readonly iv: string;
  /** Base64 ciphertext. */
  readonly ciphertext: string;
}

export interface GeneratedKey {
  readonly key: CryptoKey;
  /** Kunci AES-256 mentah dalam Base64, untuk disimpan di secret manager. */
  readonly raw: string;
}

export async function generateKey(usages: readonly KeyUsage[] = ['encrypt', 'decrypt']): Promise<GeneratedKey> {
  const generated = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [...usages]);
  if (!isCryptoKey(generated)) throw new Error('Pembuatan kunci AES-GCM gagal.');
  return { key: generated, raw: await exportKey(generated) };
}

export async function importKey(raw: string, usages: readonly KeyUsage[] = ['encrypt', 'decrypt']): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', toArrayBuffer(fromBase64(raw)), { name: 'AES-GCM' }, false, [...usages]);
}

export async function exportKey(key: CryptoKey): Promise<string> {
  return toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', key)));
}

export async function encrypt(plaintext: string, key: CryptoKey): Promise<EncryptedPayload> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(plaintext));
  return { algorithm: 'AES-GCM', iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)) };
}

export async function decrypt(payload: EncryptedPayload, key: CryptoKey): Promise<string> {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(fromBase64(payload.iv)) },
    key,
    toArrayBuffer(fromBase64(payload.ciphertext)),
  );
  return decoder.decode(plaintext);
}

export async function sha256(value: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

export function randomBytes(length: number): Uint8Array {
  if (!Number.isInteger(length) || length <= 0) throw new Error('Panjang byte acak harus bilangan bulat positif.');
  return crypto.getRandomValues(new Uint8Array(length));
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return difference === 0;
}

function isCryptoKey(value: CryptoKey | CryptoKeyPair): value is CryptoKey {
  return 'type' in value;
}

function toHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
