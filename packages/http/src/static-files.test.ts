import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { HttpContextContract } from '@quoravel/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { staticFiles } from './static-files.js';

function context(url: string, method = 'GET'): HttpContextContract {
  return { request: new Request(url, { method }) } as HttpContextContract;
}

const next = (): Promise<Response> => Promise.resolve(new Response('fallback', { status: 418 }));

describe('staticFiles', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'quoravel-static-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('menyajikan berkas di bawah prefix', async () => {
    await writeFile(join(directory, 'app.css'), 'body { color: red }');
    const middleware = staticFiles([{ prefix: '/assets', directory }]);

    const response = await middleware(context('http://localhost/assets/app.css'), next);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/css');
    expect(await response.text()).toBe('body { color: red }');
  });

  it('meneruskan ke next() saat berkas tidak ditemukan', async () => {
    const middleware = staticFiles([{ prefix: '/assets', directory }]);

    const response = await middleware(context('http://localhost/assets/missing.css'), next);

    expect(response.status).toBe(418);
  });

  it('menolak path traversal', async () => {
    await writeFile(join(directory, 'app.css'), 'x');
    const middleware = staticFiles([{ prefix: '/assets', directory }]);

    const response = await middleware(context('http://localhost/assets/..%2Fsecret.txt'), next);

    expect(response.status).toBe(418);
  });

  it('meneruskan non-GET tanpa membaca berkas', async () => {
    const middleware = staticFiles([{ prefix: '/assets', directory }]);

    const response = await middleware(context('http://localhost/assets/app.css', 'POST'), next);

    expect(response.status).toBe(418);
  });
});
