import { describe, expect, it } from 'vitest';
import { HttpRequest } from './index.js';

describe('HttpRequest', () => {
  it('parses query parameters and reads request bodies repeatedly', async () => {
    const request = HttpRequest.json('https://example.test/items?a=1&a=2&b=x', { name: 'demo' });
    expect(request.method).toBe('POST');
    expect(request.query()).toEqual({ a: '2', b: 'x' });
    await expect(request.json()).resolves.toEqual({ name: 'demo' });
    await expect(request.text()).resolves.toContain('demo');
  });

  it('applies immutable overrides without changing the original request', async () => {
    const original = HttpRequest.json('https://example.test/items', { id: 1 });
    const changed = original.with({ url: 'https://example.test/other', method: 'PUT' });
    expect(original.url.pathname).toBe('/items');
    expect(original.method).toBe('POST');
    expect(changed.url.pathname).toBe('/other');
    expect(changed.method).toBe('PUT');
    await expect(changed.json()).resolves.toEqual({ id: 1 });
  });

  it('preserves caller content type and supports headers', () => {
    const request = HttpRequest.json('https://example.test', {}, {
      headers: { 'content-type': 'application/vnd.example+json', 'x-request-id': 'abc' },
    });
    expect(request.header('content-type')).toBe('application/vnd.example+json');
    expect(request.hasHeader('x-request-id')).toBe(true);
  });
});
