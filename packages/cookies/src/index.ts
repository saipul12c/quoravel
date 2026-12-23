/**
 * @quoravel/cookies
 *
 * Cookie parsing, serialization, and an in-memory jar.
 * Works on `Cookie` / `Set-Cookie` header strings; no Node APIs.
 */

export type SameSite = 'lax' | 'strict' | 'none';

export interface CookieOptions {
  path?: string;
  domain?: string;
  maxAge?: number;
  expires?: Date;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: SameSite;
}

export interface Cookie {
  name: string;
  value: string;
  options: CookieOptions;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Parses a `Cookie` request header into name/value pairs. */
export function parseCookieHeader(header: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    if (!name) continue;
    result[name] = decode(part.slice(index + 1).trim());
  }
  return result;
}

export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  if (!name || /[;,\s]/.test(name)) throw new Error(`Nama cookie tidak valid: "${name}"`);
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
  if (options.domain) parts.push(`Domain=${options.domain}`);
  if (options.path) parts.push(`Path=${options.path}`);
  if (options.secure) parts.push('Secure');
  if (options.httpOnly) parts.push('HttpOnly');
  if (options.sameSite) parts.push(`SameSite=${capitalize(options.sameSite)}`);
  return parts.join('; ');
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export class CookieJar {
  private readonly cookies = new Map<string, Cookie>();

  constructor(header?: string) {
    if (header) this.load(header);
  }

  /** Merges a `Cookie` header into the jar. */
  load(header: string): this {
    for (const [name, value] of Object.entries(parseCookieHeader(header))) {
      this.cookies.set(name, { name, value, options: {} });
    }
    return this;
  }

  get(name: string): string | undefined {
    return this.cookies.get(name)?.value;
  }

  has(name: string): boolean {
    return this.cookies.has(name);
  }

  set(name: string, value: string, options: CookieOptions = {}): this {
    this.cookies.set(name, { name, value, options });
    return this;
  }

  /** Expires a cookie by setting `Max-Age=0`. */
  delete(name: string, options: CookieOptions = {}): this {
    this.cookies.set(name, { name, value: '', options: { ...options, maxAge: 0 } });
    return this;
  }

  clear(): void {
    this.cookies.clear();
  }

  get all(): Cookie[] {
    return [...this.cookies.values()];
  }

  /** Serializes the jar for a request `Cookie` header. */
  toHeader(): string {
    return this.all.map((cookie) => `${cookie.name}=${encodeURIComponent(cookie.value)}`).join('; ');
  }

  /** Serializes the jar as `Set-Cookie` header values. */
  toSetCookieHeaders(): string[] {
    return this.all.map((cookie) => serializeCookie(cookie.name, cookie.value, cookie.options));
  }
}
