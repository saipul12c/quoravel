import { describe, expect, it } from 'vitest';
import { compressResponse, isCompressible, negotiateEncoding, parseAcceptEncoding } from './index.js';

describe('content encoding', () => {
  it('parses quality preferences and negotiates supported encodings', () => {
    expect(parseAcceptEncoding('gzip;q=0.5, br;q=1, identity;q=0')).toEqual([
      { encoding: 'br', quality: 1 },
      { encoding: 'gzip', quality: 0.5 },
    ]);
    expect(negotiateEncoding('gzip, br;q=0.8')).toBe('gzip');
    expect(negotiateEncoding('br', { excluded: ['br'] })).toBe('identity');
    expect(negotiateEncoding(null)).toBe('identity');
  });

  it('checks content type and minimum body size', () => {
    expect(isCompressible('application/json', 2048)).toBe(true);
    expect(isCompressible('image/png', 2048)).toBe(false);
    expect(isCompressible('text/plain', 10)).toBe(false);
  });

  it('adds Vary and compresses qualifying responses with the selected encoder', async () => {
    const request = new Request('https://example.test', { headers: { 'accept-encoding': 'gzip' } });
    const response = await compressResponse(request, new Response('x'.repeat(2048), {
      headers: { 'content-type': 'text/plain' },
    }), { supported: ['gzip'], threshold: 100 }, async (body, encoding) => {
      expect(encoding).toBe('gzip');
      return new Uint8Array([...body.slice(0, 10), 1]);
    });
    expect(response.headers.get('content-encoding')).toBe('gzip');
    expect(response.headers.get('vary')).toContain('accept-encoding');
    expect(response.headers.get('content-length')).toBe('11');
  });

  it('preserves Vary on bodyless 204 and 304 responses', async () => {
    const request = new Request('https://example.test', { headers: { 'accept-encoding': 'gzip' } });
    for (const status of [204, 304]) {
      const response = await compressResponse(request, new Response(null, { status }));
      expect(response.status).toBe(status);
      expect(response.headers.get('vary')).toContain('accept-encoding');
    }
  });
});
