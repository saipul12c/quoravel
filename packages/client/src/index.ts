/**
 * @quoravel/client
 *
 * Fetch-based HTTP client usable in the browser and on the server:
 * typed responses, JSON helpers, query serialization, interceptors,
 * timeouts and a structured `HttpError`.
 */

export type QueryValue = string | number | boolean | null | undefined;

export interface QueryParams {
  [key: string]: QueryValue | QueryValue[];
}

export interface ClientOptions {
  baseUrl?: string;
  headers?: Record<string, string> | (() => Record<string, string>);
  fetch?: typeof fetch;
  timeoutMs?: number;
  credentials?: RequestCredentials;
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  query?: QueryParams;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Return the raw `Response` without parsing or throwing. */
  raw?: boolean;
}

export interface RequestContext {
  url: string;
  init: RequestInit;
}

export type RequestInterceptor = (
  context: RequestContext,
) => RequestContext | void | Promise<RequestContext | void>;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
    message?: string,
  ) {
    super(message ?? `HTTP ${status}`);
    this.name = 'HttpError';
  }
}

function buildQuery(query: QueryParams | undefined): string {
  if (!query) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null) search.append(key, String(item));
      }
    } else {
      search.append(key, String(value));
    }
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204 || response.status === 205) return undefined;
  const type = response.headers.get('content-type') ?? '';
  if (type.includes('application/json') || type.includes('+json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  const text = await response.text();
  return text === '' ? undefined : text;
}

function errorMessage(status: number, body: unknown): string {
  if (body !== null && typeof body === 'object' && 'error' in body) {
    const error = (body as { error?: { message?: unknown } }).error;
    if (error && typeof error.message === 'string') return `${status}: ${error.message}`;
  }
  return `HTTP ${status}`;
}

export class HttpClient {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string> = {};
  private headersProvider: (() => Record<string, string>) | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly credentials: RequestCredentials | undefined;
  private readonly interceptors: RequestInterceptor[] = [];

  constructor(options: ClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.credentials = options.credentials;

    if (typeof options.headers === 'function') this.headersProvider = options.headers;
    else Object.assign(this.headers, options.headers ?? {});
  }

  /** Adds a request interceptor; returns this client for chaining. */
  use(interceptor: RequestInterceptor): this {
    this.interceptors.push(interceptor);
    return this;
  }

  /** Merges static headers into every request. */
  withHeaders(headers: Record<string, string>): this {
    Object.assign(this.headers, headers);
    return this;
  }

  private resolveHeaders(): Record<string, string> {
    return { ...this.headers, ...(this.headersProvider?.() ?? {}) };
  }

  private buildUrl(path: string, query: QueryParams | undefined): string {
    const base = /^https?:\/\//i.test(path)
      ? path
      : `${this.baseUrl}${path.startsWith('/') || !this.baseUrl ? path : `/${path}`}`;
    return `${base}${buildQuery(query)}`;
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number,
    external: AbortSignal | undefined,
  ): Promise<Response> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let removeAbortListener: (() => void) | undefined;

    if (timeoutMs > 0) {
      timer = setTimeout(
        () => controller.abort(new Error(`Request timeout setelah ${timeoutMs}ms.`)),
        timeoutMs,
      );
    }

    if (external) {
      const signal = external;
      if (signal.aborted) {
        controller.abort(signal.reason);
      } else {
        const onAbort = (): void => controller.abort(signal.reason);
        signal.addEventListener('abort', onAbort, { once: true });
        removeAbortListener = () => signal.removeEventListener('abort', onAbort);
      }
    }

    try {
      return await this.fetchImpl(url, { ...init, signal: controller.signal });
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      removeAbortListener?.();
    }
  }

  async request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
    const headers = new Headers(this.resolveHeaders());
    for (const [key, value] of Object.entries(options.headers ?? {})) headers.set(key, value);

    let body: BodyInit | undefined;
    if (options.body !== undefined) {
      if (
        typeof options.body === 'string' ||
        options.body instanceof FormData ||
        options.body instanceof URLSearchParams ||
        options.body instanceof Blob ||
        options.body instanceof ArrayBuffer
      ) {
        body = options.body;
      } else {
        body = JSON.stringify(options.body);
        if (!headers.has('content-type')) headers.set('content-type', 'application/json');
      }
    }

    const init: RequestInit = {
      method: options.method ?? 'GET',
      headers,
      ...(body !== undefined ? { body } : {}),
      ...(this.credentials ? { credentials: this.credentials } : {}),
    };

    let context: RequestContext = { url: this.buildUrl(path, options.query), init };
    for (const interceptor of this.interceptors) {
      const next = await interceptor(context);
      if (next) context = next;
    }

    const response = await this.fetchWithTimeout(
      context.url,
      context.init,
      options.timeoutMs ?? this.timeoutMs,
      options.signal,
    );

    if (options.raw) return response as unknown as T;

    const payload = await parseBody(response);
    if (!response.ok) throw new HttpError(response.status, payload, errorMessage(response.status, payload));
    return payload as T;
  }

  get<T = unknown>(path: string, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: 'GET' });
  }

  post<T = unknown>(
    path: string,
    body?: unknown,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ): Promise<T> {
    return this.request<T>(path, { ...options, method: 'POST', ...(body !== undefined ? { body } : {}) });
  }

  put<T = unknown>(
    path: string,
    body?: unknown,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ): Promise<T> {
    return this.request<T>(path, { ...options, method: 'PUT', ...(body !== undefined ? { body } : {}) });
  }

  patch<T = unknown>(
    path: string,
    body?: unknown,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ): Promise<T> {
    return this.request<T>(path, {
      ...options,
      method: 'PATCH',
      ...(body !== undefined ? { body } : {}),
    });
  }

  delete<T = unknown>(
    path: string,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ): Promise<T> {
    return this.request<T>(path, { ...options, method: 'DELETE' });
  }
}

export function createClient(options: ClientOptions = {}): HttpClient {
  return new HttpClient(options);
}
