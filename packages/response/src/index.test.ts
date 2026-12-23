import { describe, expect, it } from 'vitest';
import { error, html, json, noContent, redirect, text, withResponseHeaders } from './index.js';

describe('response helpers', () => {
  it('sets content types and preserves explicit headers/status', async () => {
    const response = json({ ok: true }, { status: 201, headers: { 'content-type': 'application/problem+json' } });
    expect(response.status).toBe(201);
    expect(response.headers.get('content-type')).toBe('application/problem+json');
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(text('plain').headers.get('content-type')).toContain('text/plain');
    expect(html('<p>ok</p>').headers.get('content-type')).toContain('text/html');
  });

  it('creates redirects, empty responses, and error envelopes', async () => {
    expect(redirect('/login').headers.get('location')).toBe('/login');
    expect(noContent().status).toBe(204);
    const result = error('Not found', 404, { resource: 'post' });
    expect(result.status).toBe(404);
    await expect(result.json()).resolves.toEqual({ error: { message: 'Not found', details: { resource: 'post' } } });
  });

  it('merges response headers without discarding existing headers', async () => {
    const original = json({ ok: true }, { headers: { 'x-existing': 'yes' } });
    const merged = withResponseHeaders(original, { 'x-added': 'also' });
    expect(merged.headers.get('x-existing')).toBe('yes');
    expect(merged.headers.get('x-added')).toBe('also');
    await expect(merged.json()).resolves.toEqual({ ok: true });
  });
});
