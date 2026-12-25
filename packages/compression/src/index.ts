/**
 * @quoravel/compression
 *
 * Content-encoding negotiation and response compression for fetch-style
 * handlers. Uses only Web APIs; the encoder is pluggable so the package
 * stays runtime-agnostic (gzip, brotli, deflate, ...).
 */

export type Encoding = 'gzip' | 'br' | 'deflate' | 'identity';

export interface CompressionOptions {
  /** Encodings supported by the runtime, best first. */
  supported?: readonly Encoding[];
  /** Minimum body size in bytes. Default 1024. */
  threshold?: number;
  /** Encodings that must never be selected. */
  excluded?: readonly Encoding[];
}

export interface EncodingPreference {
  encoding: Encoding;
  quality: number;
}

export type Encoder = (body: Uint8Array, encoding: Encoding) => Promise<Uint8Array>;

const DEFAULT_SUPPORTED: readonly Encoding[] = ['br', 'gzip', 'deflate'];
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml|svg\+xml)|image\/svg\+xml)/i;

/** Parses `Accept-Encoding` with q-values, sorted by quality. */
export function parseAcceptEncoding(header: string): EncodingPreference[] {
  const preferences: EncodingPreference[] = [];
  for (const part of header.split(',')) {
    const [rawName, ...params] = part.trim().split(';');
    const name = rawName?.trim().toLowerCase();
    if (!name) continue;
    let quality = 1;
    for (const param of params) {
      const [key, value] = param.trim().split('=');
      if (key === 'q' && value !== undefined) {
        const parsed = Number.parseFloat(value);
        if (!Number.isNaN(parsed)) quality = Math.min(1, Math.max(0, parsed));
      }
    }
    if (quality > 0) preferences.push({ encoding: name as Encoding, quality });
  }
  return preferences.sort((a, b) => b.quality - a.quality);
}

/** Picks the best supported encoding for a request; `identity` as fallback. */
export function negotiateEncoding(header: string | null, options: CompressionOptions = {}): Encoding {
  if (!header) return 'identity';
  const supported = options.supported ?? DEFAULT_SUPPORTED;
  const excluded = new Set(options.excluded ?? []);
  const available = supported.filter((encoding) => !excluded.has(encoding));
  for (const preference of parseAcceptEncoding(header)) {
    if (preference.encoding === 'identity') continue;
    if ((preference.encoding as string) === '*') return available[0] ?? 'identity';
    if (available.includes(preference.encoding)) return preference.encoding;
  }
  return 'identity';
}

/** True when the content type and size are worth compressing. */
export function isCompressible(
  contentType: string | null,
  size: number,
  options: CompressionOptions = {},
): boolean {
  if (size < (options.threshold ?? 1024)) return false;
  return contentType !== null && COMPRESSIBLE.test(contentType);
}

function appendVary(headers: Headers, value: string): void {
  const current = headers.get('vary');
  if (!current) {
    headers.set('vary', value);
    return;
  }
  const values = current.toLowerCase().split(',').map((item) => item.trim());
  if (!values.includes(value)) headers.set('vary', `${current}, ${value}`);
}

/**
 * Compresses a response when the client accepts it and the body qualifies.
 * Without an encoder the response is returned with a `Vary` header only.
 */
export async function compressResponse(
  request: Request,
  response: Response,
  options: CompressionOptions = {},
  encoder?: Encoder,
): Promise<Response> {
  const headers = new Headers(response.headers);
  appendVary(headers, 'accept-encoding');
  if (response.status === 204 || response.status === 304) {
    return new Response(null, { status: response.status, statusText: response.statusText, headers });
  }

  const encoding = negotiateEncoding(request.headers.get('accept-encoding'), options);
  const body = new Uint8Array(await response.arrayBuffer());
  const contentType = response.headers.get('content-type');

  if (encoding === 'identity' || !encoder || !isCompressible(contentType, body.byteLength, options)) {
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const compressed = await encoder(body, encoding);
  // Copy so the body is backed by a plain ArrayBuffer, as BodyInit requires.
  const payload = new Uint8Array(compressed);
  headers.set('content-encoding', encoding);
  headers.set('content-length', String(payload.byteLength));
  return new Response(payload, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
