import type { HttpContextContract, Middleware } from '@quoravel/contracts';
import { clientIp } from '@quoravel/http';

const DEFAULT_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

export interface SecurityHeadersOptions {
  csp?: string;
  /** Loosens connect-src for the dev server websocket. */
  dev?: boolean;
  hsts?: boolean;
}

/** Adds baseline security headers (CSP, nosniff, frame deny, referrer policy). */
export function securityHeaders(options: SecurityHeadersOptions = {}): Middleware {
  const csp =
    options.csp ??
    (options.dev ? DEFAULT_CSP.replace("connect-src 'self'", "connect-src 'self' ws: http:") : DEFAULT_CSP);

  return async (_ctx, next) => {
    const response = await next();
    response.headers.set('content-security-policy', csp);
    response.headers.set('x-content-type-options', 'nosniff');
    response.headers.set('x-frame-options', 'DENY');
    response.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
    response.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
    if (options.hsts) {
      response.headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
    }
    return response;
  };
}

export interface CorsOptions {
  origins: string[];
  methods?: string[];
  headers?: string[];
  credentials?: boolean;
  maxAge?: number;
}

/** Explicit allowlist CORS; disabled unless this middleware is registered. */
export function cors(options: CorsOptions): Middleware {
  const apply = (headers: Headers, origin: string): void => {
    headers.set('access-control-allow-origin', origin);
    headers.set('vary', 'Origin');
    headers.set('access-control-allow-methods', (options.methods ?? ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']).join(', '));
    headers.set('access-control-allow-headers', (options.headers ?? ['content-type', 'x-csrf-token', 'x-request-id']).join(', '));
    if (options.credentials) headers.set('access-control-allow-credentials', 'true');
    if (options.maxAge !== undefined) headers.set('access-control-max-age', String(options.maxAge));
  };

  return async (ctx, next) => {
    const origin = ctx.request.headers.get('origin');
    const allowed = origin && options.origins.includes(origin) ? origin : null;

    if (ctx.request.method === 'OPTIONS' && ctx.request.headers.get('access-control-request-method')) {
      const response = new Response(null, { status: 204 });
      if (allowed) apply(response.headers, allowed);
      return response;
    }

    const response = await next();
    if (allowed) apply(response.headers, allowed);
    return response;
  };
}

export interface RateLimitOptions {
  limit?: number;
  windowMs?: number;
  key?: (ctx: HttpContextContract) => string;
  trustedProxies?: string[];
}

/**
 * In-memory fixed-window rate limiter (per instance on the beta).
 * Defaults to 60 requests/minute per IP.
 */
export function rateLimit(options: RateLimitOptions = {}): Middleware {
  const limit = options.limit ?? 60;
  const windowMs = options.windowMs ?? 60_000;
  const hits = new Map<string, number[]>();

  return async (ctx, next) => {
    const key = options.key?.(ctx) ?? clientIp(ctx.request, options.trustedProxies ?? []);
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);

    if (recent.length >= limit) {
      const retryAfter = Math.max(1, Math.ceil((windowMs - (now - recent[0]!)) / 1000));
      return new Response(
        JSON.stringify({
          error: {
            code: 'RATE_LIMITED',
            message: 'Terlalu banyak permintaan. Coba lagi nanti.',
            requestId: ctx.requestId,
          },
        }),
        {
          status: 429,
          headers: { 'content-type': 'application/json; charset=utf-8', 'retry-after': String(retryAfter) },
        },
      );
    }

    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 10_000) {
      for (const [entry, times] of hits) {
        if (times.every((time) => now - time >= windowMs)) hits.delete(entry);
      }
    }

    return next();
  };
}

/** Rejects oversized bodies early based on Content-Length (default 1 MB). */
export function bodyLimit(maxBytes = 1024 * 1024): Middleware {
  return async (ctx, next) => {
    const length = Number(ctx.request.headers.get('content-length') ?? '0');
    if (Number.isFinite(length) && length > maxBytes) {
      return new Response(
        JSON.stringify({
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: `Body melebihi batas ${maxBytes} byte.`,
            requestId: ctx.requestId,
          },
        }),
        { status: 413, headers: { 'content-type': 'application/json; charset=utf-8' } },
      );
    }
    return next();
  };
}
