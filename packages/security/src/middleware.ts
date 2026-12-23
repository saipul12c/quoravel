import type { HttpContextContract, Middleware } from '@quoravel/contracts';
import { clientIp, readBody } from '@quoravel/http';

const DEFAULT_CSP =
  "default-src 'self'; object-src 'none'; frame-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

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
    const vary = headers.get('vary');
    if (!vary || vary.split(',').every((item) => item.trim().toLowerCase() !== 'origin')) {
      headers.set('vary', vary ? `${vary}, Origin` : 'Origin');
    }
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
  /** Maximum number of distinct keys retained by this limiter (default 10,000). */
  maxKeys?: number;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

/**
 * In-memory fixed-window rate limiter. State is bounded per limiter instance;
 * use a shared store at the edge when multiple application processes are used.
 */
export function rateLimit(options: RateLimitOptions = {}): Middleware {
  const limit = options.limit ?? 60;
  const windowMs = options.windowMs ?? 60_000;
  const maxKeys = options.maxKeys ?? 10_000;
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('rateLimit limit harus bilangan bulat positif.');
  if (!Number.isFinite(windowMs) || windowMs <= 0) throw new RangeError('rateLimit windowMs harus positif.');
  if (!Number.isSafeInteger(maxKeys) || maxKeys < 1) throw new RangeError('rateLimit maxKeys harus bilangan bulat positif.');

  const buckets = new Map<string, RateLimitBucket>();
  let requests = 0;

  return async (ctx, next) => {
    const key = options.key?.(ctx) ?? clientIp(ctx.request, options.trustedProxies ?? []);
    const now = Date.now();
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size >= maxKeys || requests % 256 === 0) {
        for (const [entry, value] of buckets) {
          if (value.resetAt <= now) buckets.delete(entry);
        }
      }

      if (!bucket && buckets.size >= maxKeys) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'RATE_LIMIT_CAPACITY',
              message: 'Kapasitas limiter sementara penuh. Coba lagi nanti.',
              requestId: ctx.requestId,
            },
          }),
          { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'retry-after': '1' } },
        );
      }

      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    requests++;
    if (bucket.count >= limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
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

    bucket.count++;
    return next();
  };
}

/**
 * Enforces a streaming request-body limit, including chunked requests without
 * Content-Length. Register this middleware before any middleware that calls
 * ctx.input(); the parsed value is cached for downstream handlers.
 */
export function bodyLimit(maxBytes = 1024 * 1024): Middleware {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError('bodyLimit maxBytes harus bilangan bulat non-negatif.');
  }
  return async (ctx, next) => {
    const lengthHeader = ctx.request.headers.get('content-length');
    const length = lengthHeader === null ? 0 : Number(lengthHeader);
    if (lengthHeader !== null && (!Number.isSafeInteger(length) || length < 0)) {
      return new Response(
        JSON.stringify({ error: { code: 'INVALID_CONTENT_LENGTH', message: 'Content-Length tidak valid.', requestId: ctx.requestId } }),
        { status: 400, headers: { 'content-type': 'application/json; charset=utf-8' } },
      );
    }
    if (length > maxBytes) {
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

    if (ctx.request.body && !ctx.state.has('__input')) {
      try {
        const parsed = await readBody(ctx.request, { limit: maxBytes });
        ctx.state.set('__input', parsed.kind === 'empty' ? {} : parsed.value);
      } catch (error) {
        if (error instanceof Error && 'status' in error && error.status === 413) {
          return new Response(
            JSON.stringify({ error: { code: 'PAYLOAD_TOO_LARGE', message: `Body melebihi batas ${maxBytes} byte.`, requestId: ctx.requestId } }),
            { status: 413, headers: { 'content-type': 'application/json; charset=utf-8' } },
          );
        }
        throw error;
      }
    }

    return next();
  };
}
