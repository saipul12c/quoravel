import type { ContainerContract, HttpContextContract, SessionContract } from '@quoravel/contracts';
import { HttpException } from '@quoravel/core';
import { CookieJar } from './cookies.js';

export interface HttpContextOptions {
  requestId?: string;
  params?: Record<string, string>;
}

function randomId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `req_${uuid.replace(/-/g, '').slice(0, 20)}`;
  return `req_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/** Request-scoped context passed through middleware, handlers and bridge actions. */
export class HttpContext implements HttpContextContract {
  readonly requestId: string;
  readonly state = new Map<string, unknown>();
  readonly cookies = new CookieJar();
  readonly query: Record<string, string>;
  params: Record<string, string>;
  session: SessionContract | null = null;

  constructor(
    readonly request: Request,
    readonly container: ContainerContract,
    options: HttpContextOptions = {},
  ) {
    this.requestId = options.requestId ?? randomId();
    this.params = options.params ?? {};
    this.query = Object.fromEntries(new URL(request.url).searchParams.entries());
  }

  get url(): URL {
    return new URL(this.request.url);
  }

  get method(): string {
    return this.request.method;
  }

  param(name: string): string | undefined {
    return this.params[name];
  }

  /** Raw request input (JSON or urlencoded body) parsed once and cached. */
  async input<T = Record<string, unknown>>(): Promise<T> {
    const cached = this.state.get('__input');
    if (cached !== undefined) return cached as T;

    let parsed: unknown = {};
    const contentType = this.request.headers.get('content-type') ?? '';

    if (this.request.method !== 'GET' && this.request.method !== 'HEAD' && this.request.body) {
      const text = await this.request.text();
      if (text.length > 0) {
        if (contentType.includes('application/json')) {
          try {
            parsed = JSON.parse(text);
          } catch {
            throw new HttpException(400, 'VALIDATION_ERROR', 'Body JSON tidak valid.');
          }
        } else if (contentType.includes('application/x-www-form-urlencoded')) {
          parsed = Object.fromEntries(new URLSearchParams(text).entries());
        } else {
          parsed = text;
        }
      }
    }

    this.state.set('__input', parsed);
    return parsed as T;
  }

  json(data: unknown, init: ResponseInit = {}): Response {
    const headers = new Headers(init.headers);
    headers.set('content-type', 'application/json; charset=utf-8');
    this.cookies.attach(headers);
    return new Response(JSON.stringify(data), { ...init, headers });
  }

  html(markup: string, init: ResponseInit = {}): Response {
    const headers = new Headers(init.headers);
    headers.set('content-type', 'text/html; charset=utf-8');
    this.cookies.attach(headers);
    return new Response(markup, { ...init, headers });
  }

  text(body: string, init: ResponseInit = {}): Response {
    const headers = new Headers(init.headers);
    headers.set('content-type', 'text/plain; charset=utf-8');
    this.cookies.attach(headers);
    return new Response(body, { ...init, headers });
  }

  redirect(location: string, status = 302): Response {
    const headers = new Headers({ location });
    this.cookies.attach(headers);
    return new Response(null, { status, headers });
  }

  noContent(status = 204): Response {
    const headers = new Headers();
    this.cookies.attach(headers);
    return new Response(null, { status, headers });
  }

  flash(key: string, value: unknown): void {
    const session = this.session as (SessionContract & { flash?(key: string, value: unknown): void }) | null;
    if (!session) throw new Error('Session belum aktif: pasang sessionMiddleware.');
    if (typeof session.flash === 'function') {
      session.flash(key, value);
      return;
    }
    // Fallback for custom session implementations: store under _flash.
    const flash = (session.get<Record<string, unknown>>('_flash') ?? {}) as Record<string, unknown>;
    flash[key] = value;
    session.set('_flash', flash);
  }
}
