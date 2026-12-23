/**
 * @quoravel/request
 *
 * Isomorphic HTTP request abstraction built on the Web `Request` API.
 * Adds query parsing, typed header access, and immutable overrides.
 */

export interface RequestOverrides {
  method?: string;
  url?: string;
  headers?: HeadersInit;
  body?: BodyInit | null;
}

export class HttpRequest {
  constructor(private readonly request: Request) {}

  static from(input: RequestInfo | URL, init?: RequestInit): HttpRequest {
    return new HttpRequest(new Request(input, init));
  }

  /** Builds a JSON request; `content-type` is only set when absent. */
  static json(url: string, payload: unknown, init?: RequestInit): HttpRequest {
    const headers = new Headers(init?.headers);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
    return new HttpRequest(
      new Request(url, {
        ...init,
        method: init?.method ?? 'POST',
        headers,
        body: JSON.stringify(payload),
      }),
    );
  }

  get method(): string {
    return this.request.method;
  }

  get url(): URL {
    return new URL(this.request.url);
  }

  get headers(): Headers {
    return this.request.headers;
  }

  header(name: string): string | null {
    return this.request.headers.get(name);
  }

  hasHeader(name: string): boolean {
    return this.request.headers.has(name);
  }

  /** Parsed query string; the last value wins for repeated keys. */
  query(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [key, value] of this.url.searchParams) result[key] = value;
    return result;
  }

  queryParam(name: string): string | null {
    return this.url.searchParams.get(name);
  }

  async text(): Promise<string> {
    return this.request.clone().text();
  }

  async json<T = unknown>(): Promise<T> {
    return (await this.request.clone().json()) as T;
  }

  async formData(): Promise<FormData> {
    return this.request.clone().formData();
  }

  /** Returns a new request with overrides applied; the original is untouched. */
  with(overrides: RequestOverrides): HttpRequest {
    const body = overrides.body !== undefined ? overrides.body : this.request.clone().body;
    const init: RequestInit & { duplex?: 'half' } = {
      method: overrides.method ?? this.request.method,
      headers: overrides.headers ?? this.request.headers,
      body,
    };
    // Node's Fetch implementation requires duplex when a ReadableStream body is reused.
    if (body instanceof ReadableStream) init.duplex = 'half';
    return new HttpRequest(new Request(overrides.url ?? this.request.url, init));
  }

  toRequest(): Request {
    return this.request;
  }
}

export function createRequest(input: RequestInfo | URL, init?: RequestInit): HttpRequest {
  return HttpRequest.from(input, init);
}
