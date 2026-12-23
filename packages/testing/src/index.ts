import type {
  ContainerContract,
  HttpContextContract,
  SessionContract,
} from '@quoravel/contracts';
import { Application, Container } from '@quoravel/core';

/**
 * @quoravel/testing
 *
 * Test doubles for Quoravel applications: a fresh IoC container, a fake
 * `HttpContextContract`, an in-memory session and tiny response assertions.
 */

export { Container } from '@quoravel/core';
export type { HttpContextContract, SessionContract } from '@quoravel/contracts';

export interface TestContextOptions {
  method?: string;
  url?: string;
  body?: unknown;
  params?: Record<string, string>;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  container?: ContainerContract;
  session?: SessionContract | null;
  requestId?: string;
}

export function createTestContainer(): Container {
  return new Container();
}

export function createTestApplication(basePath: string = process.cwd()): Application {
  return new Application(basePath);
}

/** In-memory session honouring `SessionContract`. */
export function createTestSession(initial: Record<string, unknown> = {}): SessionContract {
  const values: Record<string, unknown> = { ...initial };
  const flashedValues = new Map<string, unknown>();

  return {
    id: 'test-session',
    get: <T = unknown>(key: string, fallback?: T): T | undefined =>
      (values[key] as T | undefined) ?? fallback,
    set: (key: string, value: unknown): void => {
      values[key] = value;
    },
    has: (key: string): boolean => Object.hasOwn(values, key),
    forget: (key: string): void => {
      delete values[key];
    },
    all: (): Record<string, unknown> => ({ ...values }),
    regenerate: (): void => {
      // Test session tanpa identitas nyata: tidak ada yang perlu dirotasi.
    },
    destroy: (): void => {
      for (const key of Object.keys(values)) delete values[key];
    },
    flashed: <T = unknown>(key: string): T | undefined => flashedValues.get(key) as T | undefined,
    flash: (key: string, value: unknown): void => {
      flashedValues.set(key, value);
    },
  };
}

/** Builds a fake `HttpContextContract` for route and middleware tests. */
export function createTestContext(options: TestContextOptions = {}): HttpContextContract {
  const method = (options.method ?? 'GET').toUpperCase();
  const rawUrl = options.url ?? 'http://localhost/';
  const url = rawUrl.startsWith('/') ? `http://localhost${rawUrl}` : rawUrl;

  const headers = new Headers(options.headers ?? {});

  const rawBody = options.body;
  let body: BodyInit | undefined;
  if (rawBody !== undefined && method !== 'GET' && method !== 'HEAD') {
    if (typeof rawBody === 'string') {
      body = rawBody;
    } else {
      body = JSON.stringify(rawBody);
      if (!headers.has('content-type')) headers.set('content-type', 'application/json');
    }
  }

  const request = new Request(url, {
    method,
    headers,
    ...(body !== undefined ? { body } : {}),
  });

  const params = options.params ?? {};
  const query = options.query ?? Object.fromEntries(new URL(url).searchParams);
  const session = options.session ?? null;
  const flashes = new Map<string, unknown>();

  const input = async <T = Record<string, unknown>>(): Promise<T> => {
    if (rawBody === undefined) return {} as T;
    if (typeof rawBody === 'object' && rawBody !== null) return rawBody as T;
    if (typeof rawBody !== 'string') return {} as T;

    const contentType = headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      try {
        return JSON.parse(rawBody) as T;
      } catch {
        return {} as T;
      }
    }

    return Object.fromEntries(new URLSearchParams(rawBody)) as unknown as T;
  };

  const withHeaders = (init: ResponseInit | undefined, contentType: string): ResponseInit => {
    const responseHeaders = new Headers(init?.headers);
    if (!responseHeaders.has('content-type')) responseHeaders.set('content-type', contentType);
    return { ...(init ?? {}), headers: responseHeaders };
  };

  return {
    request,
    params,
    query,
    container: options.container ?? createTestContainer(),
    requestId: options.requestId ?? 'test-request',
    state: new Map<string, unknown>(),
    session,
    param: (name: string): string | undefined => params[name],
    input,
    flash: (key: string, value: unknown): void => {
      flashes.set(key, value);
      session?.flash(key, value);
    },
    json: (data: unknown, init?: ResponseInit): Response =>
      new Response(JSON.stringify(data), withHeaders(init, 'application/json; charset=utf-8')),
    html: (markup: string, init?: ResponseInit): Response =>
      new Response(markup, withHeaders(init, 'text/html; charset=utf-8')),
    text: (value: string, init?: ResponseInit): Response =>
      new Response(value, withHeaders(init, 'text/plain; charset=utf-8')),
    redirect: (location: string, status = 302): Response =>
      new Response(null, { status, headers: { location } }),
    noContent: (status = 204): Response => new Response(null, { status }),
  };
}

export async function readJson<T = unknown>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

export async function readText(response: Response): Promise<string> {
  return response.text();
}

/** Asserts the status code and returns the same response for chaining. */
export function expectStatus(response: Response, status: number): Response {
  if (response.status !== status) {
    throw new Error(`Expected HTTP ${status}, received ${response.status}.`);
  }
  return response;
}
