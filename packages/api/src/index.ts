import type { ErrorPayload, HttpContextContract } from '@quoravel/contracts';

/**
 * @quoravel/api
 *
 * REST API response helpers: JSON envelopes, pagination metadata, resource
 * transformation and the shared error envelope from `@quoravel/contracts`.
 */

export interface ApiMeta {
  [key: string]: unknown;
}

export interface ApiEnvelope<T> {
  data: T;
  meta?: ApiMeta;
}

export interface PaginationMeta {
  currentPage: number;
  perPage: number;
  total: number;
  lastPage: number;
  from: number;
  to: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface PaginateOptions {
  page: number;
  perPage: number;
  total: number;
}

function json(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...headers,
    },
  });
}

/** Wraps `data` in the standard `{ data, meta? }` envelope. */
export function apiResponse<T>(data: T, status = 200, meta?: ApiMeta): Response {
  const body: ApiEnvelope<T> = meta ? { data, meta } : { data };
  return json(body, status);
}

export function ok<T>(data: T, meta?: ApiMeta): Response {
  return apiResponse(data, 200, meta);
}

export function created<T>(data: T): Response {
  return apiResponse(data, 201);
}

export function accepted<T>(data: T): Response {
  return apiResponse(data, 202);
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

/** Builds the shared error envelope with an HTTP status. */
export function fail(
  code: string,
  message: string,
  status = 400,
  fields?: Record<string, string[]>,
): Response {
  const error: ErrorPayload = { code, message, ...(fields ? { fields } : {}) };
  return json({ error }, status);
}

export function notFound(message = 'Sumber daya tidak ditemukan.'): Response {
  return fail('NOT_FOUND', message, 404);
}

export function unauthorized(message = 'Autentikasi diperlukan.'): Response {
  return fail('UNAUTHORIZED', message, 401);
}

export function forbidden(message = 'Akses ditolak.'): Response {
  return fail('FORBIDDEN', message, 403);
}

export function validationFailed(fields: Record<string, string[]>, message = 'Input tidak valid.'): Response {
  return fail('VALIDATION_ERROR', message, 422, fields);
}

/** Computes pagination metadata from a page slice. */
export function paginate<T>(items: readonly T[], options: PaginateOptions): Paginated<T> {
  const perPage = Math.max(1, Math.trunc(options.perPage));
  const total = Math.max(0, Math.trunc(options.total));
  const page = Math.min(Math.max(1, Math.trunc(options.page)), Math.max(1, Math.ceil(total / perPage)));
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);

  return {
    data: [...items],
    meta: { currentPage: page, perPage, total, lastPage, from, to },
  };
}

/** Transforms a single item before serialization. */
export class ApiResource<T> {
  private readonly value: T;
  private readonly transform: ((value: T) => unknown) | undefined;

  constructor(value: T, transform?: (value: T) => unknown) {
    this.value = value;
    this.transform = transform;
  }

  toJSON(): unknown {
    return this.transform ? this.transform(this.value) : this.value;
  }
}

export function apiResource<T>(value: T, transform?: (value: T) => unknown): ApiResource<T> {
  return new ApiResource(value, transform);
}

/** Extracts a bearer token from the request headers. */
export function bearerToken(ctx: HttpContextContract): string | null {
  const header = ctx.request.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1]?.trim() ?? null;
}
