export interface CookieOptions {
  maxAge?: number;
  expires?: Date;
  path?: string;
  domain?: string;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
}

export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) {
    throw new TypeError('Nama cookie tidak valid.');
  }
  if (options.path && [...options.path].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f || character === ';';
  })) {
    throw new TypeError('Path cookie tidak valid.');
  }
  if (options.domain && !/^\.?[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/.test(options.domain)) {
    throw new TypeError('Domain cookie tidak valid.');
  }
  if (options.maxAge !== undefined && !Number.isFinite(options.maxAge)) {
    throw new TypeError('Max-Age cookie harus berupa angka finite.');
  }
  if (options.expires && !Number.isFinite(options.expires.getTime())) {
    throw new TypeError('Tanggal kedaluwarsa cookie tidak valid.');
  }
  if (options.sameSite !== undefined && !['Strict', 'Lax', 'None'].includes(options.sameSite)) {
    throw new TypeError('SameSite cookie tidak valid.');
  }
  if (options.sameSite === 'None' && !options.secure) {
    throw new TypeError('SameSite=None membutuhkan atribut Secure.');
  }

  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
  parts.push(`Path=${options.path ?? '/'}`);
  if (options.domain) parts.push(`Domain=${options.domain}`);
  if (options.secure) parts.push('Secure');
  if (options.httpOnly) parts.push('HttpOnly');
  parts.push(`SameSite=${options.sameSite ?? 'Lax'}`);
  return parts.join('; ');
}

/** Collects cookies set during a request and attaches them to a response. */
export class CookieJar {
  private readonly cookies: string[] = [];

  set(name: string, value: string, options: CookieOptions = {}): void {
    this.cookies.push(serializeCookie(name, value, options));
  }

  forget(name: string, options: CookieOptions = {}): void {
    this.set(name, '', { ...options, maxAge: 0, expires: new Date(0) });
  }

  get all(): readonly string[] {
    return this.cookies;
  }

  attach(headers: Headers): void {
    for (const cookie of this.cookies) headers.append('set-cookie', cookie);
  }
}

/** Parses the `Cookie` header into a plain object. */
export function parseCookies(header: string | null): Record<string, string> {
  const result = Object.create(null) as Record<string, string>;
  if (!header) return result;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (!name) continue;
    try {
      result[name] = decodeURIComponent(value);
    } catch {
      result[name] = value;
    }
  }
  return result;
}
