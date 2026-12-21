import { createHmac, timingSafeEqual } from 'node:crypto';

/** Signs a cookie value with HMAC-SHA256: `<value>.<base64url signature>`. */
export function signValue(value: string, secret: string): string {
  const signature = createHmac('sha256', secret).update(value).digest('base64url');
  return `${value}.${signature}`;
}

/** Verifies and returns the original value, or `null` when tampered. */
export function unsignValue(signed: string, secret: string): string | null {
  const index = signed.lastIndexOf('.');
  if (index <= 0) return null;

  const value = signed.slice(0, index);
  const provided = Buffer.from(signed.slice(index + 1), 'base64url');
  const expected = createHmac('sha256', secret).update(value).digest();
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;
  return value;
}
