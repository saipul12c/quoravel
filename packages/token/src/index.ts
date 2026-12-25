/**
 * @quoravel/token
 *
 * Compact signed tokens (JWT-shaped) using HMAC-SHA-256 from Web
 * Crypto, plus base64url helpers and claim checks.
 */

export interface TokenPayload {
  sub?: string;
  iss?: string;
  aud?: string | string[];
  iat?: number;
  exp?: number;
  [claim: string]: unknown;
}

export interface CreateTokenOptions {
  ttlSeconds?: number;
  issuer?: string;
  audience?: string;
  now?: number;
}

export type VerifyTokenResult =
  | { valid: true; payload: TokenPayload }
  | { valid: false; reason: 'malformed' | 'signature' | 'expired' | 'issuer' | 'audience' };

export interface VerifyTokenOptions {
  issuer?: string;
  audience?: string;
  clockSkewSeconds?: number;
  now?: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - (normalized.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function encodeJson(value: unknown): string {
  const json = JSON.stringify(value);
  if (json === undefined) throw new Error('Nilai tidak dapat diserialisasi ke JSON.');
  return base64UrlEncode(encoder.encode(json));
}

function decodeJson(value: string): unknown {
  return JSON.parse(decoder.decode(base64UrlDecode(value))) as unknown;
}

async function sign(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
  return base64UrlEncode(new Uint8Array(signature));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

export async function createToken(
  payload: TokenPayload,
  secret: string,
  options: CreateTokenOptions = {},
): Promise<string> {
  if (!secret) throw new Error('Secret token tidak boleh kosong.');
  if (options.ttlSeconds !== undefined && (!Number.isFinite(options.ttlSeconds) || options.ttlSeconds < 0)) {
    throw new Error('TTL token harus berupa angka finite non-negatif.');
  }
  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(now)) throw new Error('Waktu token harus berupa angka finite.');
  const claims: TokenPayload = { ...payload, iat: payload.iat ?? now };
  if (claims.exp === undefined && options.ttlSeconds !== undefined) claims.exp = now + options.ttlSeconds;
  if (claims.iss === undefined && options.issuer !== undefined) claims.iss = options.issuer;
  if (claims.aud === undefined && options.audience !== undefined) claims.aud = options.audience;
  const data = `${encodeJson({ alg: 'HS256', typ: 'JWT' })}.${encodeJson(claims)}`;
  return `${data}.${await sign(data, secret)}`;
}

/** Decodes the payload without verifying the signature. */
export function decodeToken(token: string): TokenPayload | null {
  const segments = token.split('.');
  const payload = segments[1];
  if (segments.length !== 3 || !payload) return null;
  try {
    const decoded = decodeJson(payload);
    return typeof decoded === 'object' && decoded !== null ? (decoded as TokenPayload) : null;
  } catch {
    return null;
  }
}

export async function verifyToken(
  token: string,
  secret: string,
  options: VerifyTokenOptions = {},
): Promise<VerifyTokenResult> {
  const segments = token.split('.');
  const header = segments[0];
  const payload = segments[1];
  const signature = segments[2];
  if (segments.length !== 3 || !header || !payload || !signature) {
    return { valid: false, reason: 'malformed' };
  }
  if (!timingSafeEqual(await sign(`${header}.${payload}`, secret), signature)) {
    return { valid: false, reason: 'signature' };
  }
  const claims = decodeToken(token);
  if (!claims) return { valid: false, reason: 'malformed' };
  let tokenHeader: unknown;
  try {
    tokenHeader = decodeJson(header);
  } catch {
    return { valid: false, reason: 'malformed' };
  }
  if (
    typeof tokenHeader !== 'object' || tokenHeader === null ||
    (tokenHeader as Record<string, unknown>).alg !== 'HS256' ||
    (tokenHeader as Record<string, unknown>).typ !== 'JWT'
  ) return { valid: false, reason: 'malformed' };
  if (claims.exp !== undefined && !Number.isFinite(claims.exp)) return { valid: false, reason: 'malformed' };
  if (claims.iat !== undefined && !Number.isFinite(claims.iat)) return { valid: false, reason: 'malformed' };
  if (claims.iss !== undefined && typeof claims.iss !== 'string') return { valid: false, reason: 'malformed' };
  if (claims.aud !== undefined && typeof claims.aud !== 'string' &&
      (!Array.isArray(claims.aud) || claims.aud.some((item) => typeof item !== 'string'))) {
    return { valid: false, reason: 'malformed' };
  }
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const skew = options.clockSkewSeconds ?? 60;
  if (!Number.isFinite(now) || !Number.isFinite(skew) || skew < 0) {
    return { valid: false, reason: 'malformed' };
  }
  if (claims.exp !== undefined && claims.exp + skew < now) return { valid: false, reason: 'expired' };
  if (options.issuer !== undefined && claims.iss !== options.issuer) return { valid: false, reason: 'issuer' };
  if (options.audience !== undefined) {
    const aud = claims.aud;
    const audiences = typeof aud === 'string' ? [aud] : Array.isArray(aud) ? aud : [];
    if (!audiences.includes(options.audience)) return { valid: false, reason: 'audience' };
  }
  return { valid: true, payload: claims };
}
