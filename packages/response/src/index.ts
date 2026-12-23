/**
 * @quoravel/response
 *
 * Small helpers for building Web `Response` objects with consistent
 * headers, status codes, and JSON error envelopes.
 */

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface ResponseOptions {
  status?: number;
  headers?: HeadersInit;
}

function withHeaders(headers: HeadersInit | undefined, defaults: Record<string, string>): Headers {
  const result = new Headers(headers);
  for (const [key, value] of Object.entries(defaults)) {
    if (!result.has(key)) result.set(key, value);
  }
  return result;
}

/** JSON response with `application/json` unless overridden. */
export function json<T>(payload: T, options: ResponseOptions = {}): Response {
  return new Response(JSON.stringify(payload), {
    status: options.status ?? 200,
    headers: withHeaders(options.headers, { 'content-type': 'application/json; charset=utf-8' }),
  });
}

export function text(body: string, options: ResponseOptions = {}): Response {
  return new Response(body, {
    status: options.status ?? 200,
    headers: withHeaders(options.headers, { 'content-type': 'text/plain; charset=utf-8' }),
  });
}

export function html(body: string, options: ResponseOptions = {}): Response {
  return new Response(body, {
    status: options.status ?? 200,
    headers: withHeaders(options.headers, { 'content-type': 'text/html; charset=utf-8' }),
  });
}

/** Empty response, `204` by default. */
export function noContent(options: ResponseOptions = {}): Response {
  return new Response(null, {
    status: options.status ?? 204,
    headers: options.headers ?? {},
  });
}

export function redirect(location: string, status: 301 | 302 | 303 | 307 | 308 = 302): Response {
  return new Response(null, { status, headers: { location } });
}

/** JSON error envelope: `{ error: { message, details? } }`. */
export function error(message: string, status = 500, details?: unknown): Response {
  return json(
    { error: { message, ...(details === undefined ? {} : { details }) } },
    { status },
  );
}

/** Copies `response` and merges extra headers into it. */
export function withResponseHeaders(response: Response, headers: HeadersInit): Response {
  const merged = new Headers(response.headers);
  new Headers(headers).forEach((value, key) => merged.set(key, value));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged,
  });
}
