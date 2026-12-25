import { HttpException } from '@quoravel/core';

/** Attached by the Node adapter so `clientIp()` can see the socket address. */
export const REMOTE_ADDRESS = Symbol.for('quoravel.remoteAddress');

export function parseQuery(url: URL | string): Record<string, string> {
  const search = typeof url === 'string' ? new URL(url, 'http://localhost').searchParams : url.searchParams;
  // Object.fromEntries creates own data properties even for "__proto__".
  return Object.fromEntries(search.entries());
}

export interface BodyOptions {
  /** Maximum body size in bytes (default 1 MB). */
  limit?: number;
}

export type ParsedBody =
  | { kind: 'empty'; value: Record<string, never> }
  | { kind: 'json' | 'form' | 'text'; value: unknown };

function assertBodyLimit(limit: number): void {
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new RangeError('Batas ukuran body harus berupa bilangan bulat aman non-negatif.');
  }
}

/**
 * Reads the request body as text, aborting as soon as the byte limit is
 * exceeded (Content-Length is optional, so the limit must be enforced while
 * streaming rather than after buffering the whole body).
 */
export async function readTextWithLimit(request: Request, limit: number): Promise<string> {
  assertBodyLimit(limit);
  if (!request.body) return '';

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        throw new HttpException(413, 'PAYLOAD_TOO_LARGE', `Body melebihi batas ${limit} byte.`);
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Stream sudah ditutup/dibatalkan.
    }
  }
}

/**
 * Reads and parses a request body. Supports JSON and urlencoded forms only
 * (multipart upload is out of scope for the beta).
 */
export async function readBody(request: Request, options: BodyOptions = {}): Promise<ParsedBody> {
  const limit = options.limit ?? 1024 * 1024;
  assertBodyLimit(limit);

  if (request.method === 'GET' || request.method === 'HEAD' || !request.body) {
    return { kind: 'empty', value: {} };
  }

  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (declaredLength > limit) {
    throw new HttpException(413, 'PAYLOAD_TOO_LARGE', `Body melebihi batas ${limit} byte.`);
  }

  const text = await readTextWithLimit(request, limit);

  if (text.length === 0) return { kind: 'empty', value: {} };

  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      return { kind: 'json', value: JSON.parse(text) };
    } catch (cause) {
      throw new HttpException(400, 'VALIDATION_ERROR', 'Body JSON tidak valid.', undefined, { cause });
    }
  }

  if (contentType.includes('application/x-www-form-urlencoded')) {
    return { kind: 'form', value: Object.fromEntries(new URLSearchParams(text).entries()) };
  }

  return { kind: 'text', value: text };
}

/** Parses a dotted IPv4 address into four bytes, or null when invalid. */
function parseIPv4(value: string): number[] | null {
  const parts = value.split('.');
  if (parts.length !== 4) return null;

  const bytes: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number.parseInt(part, 10);
    if (octet < 0 || octet > 255) return null;
    bytes.push(octet);
  }
  return bytes;
}

/** Parses an IPv6 address (with `::` compression and IPv4 tail) into 16 bytes. */
function parseIPv6(value: string): number[] | null {
  let input = value.split('%')[0]!.toLowerCase();
  if (input.length === 0) return null;

  if (input.includes('.')) {
    const lastColon = input.lastIndexOf(':');
    if (lastColon < 0) return null;
    const tail = parseIPv4(input.slice(lastColon + 1));
    if (!tail) return null;
    const high = ((tail[0]! << 8) | tail[1]!).toString(16);
    const low = ((tail[2]! << 8) | tail[3]!).toString(16);
    input = `${input.slice(0, lastColon + 1)}${high}:${low}`;
  }

  const halves = input.split('::');
  if (halves.length > 2) return null;

  const toHextets = (part: string): number[] | null => {
    if (part === '') return [];
    const hextets: number[] = [];
    for (const group of part.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
      hextets.push(Number.parseInt(group, 16));
    }
    return hextets;
  };

  const head = toHextets(halves[0] ?? '');
  const tail = halves.length === 2 ? toHextets(halves[1] ?? '') : [];
  if (!head || !tail) return null;

  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 0 : missing !== 0) return null;

  const groups = [...head, ...new Array<number>(missing).fill(0), ...tail];
  const bytes: number[] = [];
  for (const group of groups) bytes.push((group >> 8) & 0xff, group & 0xff);
  return bytes;
}

interface ParsedIp {
  bytes: number[];
  family: 4 | 6;
}

function parseIp(value: string): ParsedIp | null {
  if (value.includes(':')) {
    const bytes = parseIPv6(value);
    return bytes ? { bytes, family: 6 } : null;
  }
  const bytes = parseIPv4(value);
  return bytes ? { bytes, family: 4 } : null;
}

/** Maps an IPv4 address into its IPv4-mapped IPv6 form (`::ffff:a.b.c.d`). */
function toMappedIPv6(bytes: number[]): number[] {
  return [...new Array<number>(10).fill(0), 0xff, 0xff, ...bytes];
}

/** Returns true when `ip` is inside `entry` (exact IP or CIDR, v4 or v6). */
export function ipMatches(ip: string, entry: string): boolean {
  if (!entry) return false;

  const parts = entry.split('/');
  if (parts.length > 2) return false;
  const [networkPart, bitsRaw] = parts;
  if (!networkPart) return false;

  const target = parseIp(ip);
  const network = parseIp(networkPart);
  if (!target || !network) return false;

  let targetBytes = target.bytes;
  let networkBytes = network.bytes;
  let bitsOffset = 0;
  if (target.family !== network.family) {
    if (target.family === 4) {
      targetBytes = toMappedIPv6(targetBytes);
    } else {
      networkBytes = toMappedIPv6(networkBytes);
      bitsOffset = 96;
    }
  }

  const maxBits = targetBytes.length * 8;
  let bits: number;
  if (bitsRaw === undefined) {
    bits = maxBits;
  } else {
    if (!/^\d+$/.test(bitsRaw)) return false;
    const networkMaxBits = network.family === 4 ? 32 : 128;
    const rawBits = Number.parseInt(bitsRaw, 10);
    if (!Number.isInteger(rawBits) || rawBits < 0 || rawBits > networkMaxBits) return false;
    bits = rawBits + bitsOffset;
  }
  if (bits < 0 || bits > maxBits) return false;

  const fullBytes = Math.floor(bits / 8);
  for (let index = 0; index < fullBytes; index++) {
    if (targetBytes[index] !== networkBytes[index]) return false;
  }

  const remaining = bits % 8;
  if (remaining === 0) return true;
  const mask = (0xff << (8 - remaining)) & 0xff;
  return (targetBytes[fullBytes]! & mask) === (networkBytes[fullBytes]! & mask);
}

/**
 * Resolves the client IP using the socket peer by default. X-Forwarded-For is
 * trusted only when the direct peer is trusted; the chain is then walked from
 * right to left so untrusted clients cannot spoof the left-most address.
 */
export function clientIp(request: Request, trustedProxies: string[] = []): string {
  const remote = (request as { [REMOTE_ADDRESS]?: string })[REMOTE_ADDRESS] ?? '';
  if (!remote || !parseIp(remote)) return 'unknown';

  const forwarded = request.headers.get('x-forwarded-for');
  const remoteIsTrusted = trustedProxies.some((proxy) => ipMatches(remote, proxy));
  if (!forwarded || !remoteIsTrusted) return remote;

  const chain = forwarded.split(',').map((value) => value.trim());
  let current = remote;
  for (let index = chain.length - 1; index >= 0; index--) {
    if (!trustedProxies.some((proxy) => ipMatches(current, proxy))) return current;
    const candidate = chain[index];
    if (!candidate || !parseIp(candidate)) return remote;
    current = candidate;
  }
  return current;
}
