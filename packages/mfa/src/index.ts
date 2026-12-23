/**
 * @quoravel/mfa
 *
 * Multi-factor authentication: RFC 4226/6238 HOTP and TOTP codes,
 * Base32 secrets and one-time recovery codes, all on Web Crypto.
 */

export interface TotpOptions {
  /** Time step in seconds. Default 30. */
  period?: number;
  /** Code length. Default 6. */
  digits?: number;
  /** Unix time in milliseconds. Default Date.now(). */
  now?: number;
}

export interface TotpVerificationOptions extends TotpOptions {
  /** Accepted counter offsets before and after the current step. Default 1 (maximum 10). */
  window?: number;
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function validateTotpOptions(options: TotpOptions): void {
  const period = options.period ?? 30;
  const digits = options.digits ?? 6;
  const now = options.now ?? Date.now();
  if (!Number.isSafeInteger(period) || period <= 0) throw new RangeError('TOTP period must be a positive integer.');
  if (digits !== 6 && digits !== 8) throw new RangeError('TOTP digits must be 6 or 8.');
  if (!Number.isSafeInteger(now) || now < 0) throw new RangeError('TOTP now must be a non-negative safe-integer timestamp.');
}

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31] ?? '';
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31] ?? '';
  return output;
}

export function base32Decode(input: string): Uint8Array {
  if (typeof input !== 'string') throw new TypeError('TOTP secret must be a Base32 string.');
  const clean = input.replace(/[\s=]/g, '').toUpperCase();
  if (clean.length === 0) throw new Error('TOTP secret must not be empty.');
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) throw new Error(`Karakter Base32 tidak valid: ${char}`);
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(bytes);
}

async function hmacCode(secret: Uint8Array, counter: number, digits: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', toArrayBuffer(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const message = new Uint8Array(8);
  new DataView(message.buffer).setBigUint64(0, BigInt(counter), false);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, message));
  const offset = (signature[signature.length - 1] ?? 0) & 0x0f;
  const binary =
    (((signature[offset] ?? 0) & 0x7f) << 24) |
    (((signature[offset + 1] ?? 0) & 0xff) << 16) |
    (((signature[offset + 2] ?? 0) & 0xff) << 8) |
    ((signature[offset + 3] ?? 0) & 0xff);
  return (binary % 10 ** digits).toString().padStart(digits, '0');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}

function decodeTotpSecret(secret: string): Uint8Array {
  const key = base32Decode(secret);
  if (key.byteLength < 16) throw new RangeError('TOTP secret must contain at least 128 bits (16 bytes).');
  return key;
}

function counterAt(options: TotpOptions): number {
  validateTotpOptions(options);
  return Math.floor((options.now ?? Date.now()) / 1000 / (options.period ?? 30));
}

/** Generates a random Base32 secret suitable for authenticator apps. */
export function generateTotpSecret(byteLength = 20): string {
  if (!Number.isSafeInteger(byteLength) || byteLength < 16 || byteLength > 1024) {
    throw new RangeError('TOTP secret byteLength must be an integer between 16 and 1024.');
  }
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base32Encode(bytes);
}

export async function generateTotp(secret: string, options: TotpOptions = {}): Promise<string> {
  const counter = counterAt(options);
  const digits = options.digits ?? 6;
  const key = decodeTotpSecret(secret);
  return hmacCode(key, counter, digits);
}

export async function verifyTotp(
  secret: string,
  code: string,
  options: TotpVerificationOptions = {},
): Promise<boolean> {
  const counter = counterAt(options);
  const window = options.window ?? 1;
  const digits = options.digits ?? 6;
  if (!Number.isSafeInteger(window) || window < 0 || window > 10) {
    throw new RangeError('TOTP window must be an integer between 0 and 10.');
  }
  const key = decodeTotpSecret(secret);
  if (typeof code !== 'string' || !new RegExp(`^\\d{${digits}}$`).test(code)) return false;
  for (let offset = -window; offset <= window; offset += 1) {
    const candidateCounter = counter + offset;
    if (candidateCounter < 0) continue;
    if (timingSafeEqual(await hmacCode(key, candidateCounter, digits), code)) return true;
  }
  return false;
}

/** Generates single-use recovery codes that should be hashed before storage. */
export function generateRecoveryCodes(count = 8, length = 10): string[] {
  if (!Number.isSafeInteger(count) || count < 1 || count > 100) throw new RangeError('Recovery code count must be between 1 and 100.');
  if (!Number.isSafeInteger(length) || length < 8 || length > 64) throw new RangeError('Recovery code length must be between 8 and 64.');
  return Array.from({ length: count }, () => {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return base32Encode(bytes).slice(0, length);
  });
}
