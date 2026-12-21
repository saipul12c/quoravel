import { HttpException } from '@quoravel/core';

/** Attached by the Node adapter so `clientIp()` can see the socket address. */
export const REMOTE_ADDRESS = Symbol.for('quoravel.remoteAddress');

export function parseQuery(url: URL | string): Record<string, string> {
  const search = typeof url === 'string' ? new URL(url, 'http://localhost').searchParams : url.searchParams;
  const query: Record<string, string> = {};
  for (const [key, value] of search.entries()) query[key] = value;
  return query;
}

export interface BodyOptions {
  /** Maximum body size in bytes (default 1 MB). */
  limit?: number;
}

export type ParsedBody =
  | { kind: 'empty'; value: Record<string, never> }
  | { kind: 'json' | 'form' | 'text'; value: unknown };

/**
 * Reads and parses a request body. Supports JSON and urlencoded forms only
 * (multipart upload is out of scope for the beta).
 */
export async function readBody(request: Request, options: BodyOptions = {}): Promise<ParsedBody> {
  const limit = options.limit ?? 1024 * 1024;

  if (request.method === 'GET' || request.method === 'HEAD' || !request.body) {
    return { kind: 'empty', value: {} };
  }

  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (declaredLength > limit) {
    throw new HttpException(413, 'PAYLOAD_TOO_LARGE', `Body melebihi batas ${limit} byte.`);
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > limit) {
    throw new HttpException(413, 'PAYLOAD_TOO_LARGE', `Body melebihi batas ${limit} byte.`);
  }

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

/** Returns true when `ip` is inside `entry` (exact IP or CIDR). */
export function ipMatches(ip: string, entry: string): boolean {
  if (!entry) return false;
  if (!entry.includes('/')) return ip === entry;

  const [network, bitsRaw] = entry.split('/');
  if (!network || !bitsRaw) return false;
  const bits = Number.parseInt(bitsRaw, 10);

  if (network.includes(':') || ip.includes(':')) {
    // Pragmatic IPv6 handling: compare the textual prefix.
    return ip.toLowerCase().startsWith(network.toLowerCase().replace(/:+$/, ''));
  }

  const toInt = (value: string): number | null => {
    const parts = value.split('.');
    if (parts.length !== 4) return null;
    let result = 0;
    for (const part of parts) {
      const octet = Number.parseInt(part, 10);
      if (Number.isNaN(octet) || octet < 0 || octet > 255) return null;
      result = (result << 8) | octet;
    }
    return result >>> 0;
  };

  const target = toInt(ip);
  const base = toInt(network);
  if (target === null || base === null || bits < 0 || bits > 32) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (target & mask) === (base & mask);
}

/**
 * Resolves the client IP, honoring `X-Forwarded-For` only when the direct
 * peer is a trusted proxy.
 */
export function clientIp(request: Request, trustedProxies: string[] = []): string {
  const remote = (request as { [REMOTE_ADDRESS]?: string })[REMOTE_ADDRESS] ?? '';
  const forwarded = request.headers.get('x-forwarded-for');
  const trusted = remote.length > 0 && trustedProxies.some((proxy) => ipMatches(remote, proxy));

  if (forwarded && trusted) {
    return forwarded.split(',')[0]?.trim() ?? remote;
  }
  return remote || forwarded?.split(',')[0]?.trim() || 'unknown';
}
