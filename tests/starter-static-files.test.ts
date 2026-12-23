import { mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Application } from '@quoravel/core';
import { HttpContext } from '@quoravel/http';
import { staticFiles } from '../starters/default-app/app/Http/Middleware/staticFiles.js';

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe('staticFiles', () => {
  it('supports HEAD requests without returning a response body', async () => {
    const root = await mkdtemp(join(tmpdir(), 'quoravel-static-head-'));
    directories.push(root);
    await writeFile(join(root, 'app.css'), 'body { color: red; }');
    const middleware = staticFiles([{ prefix: '/assets/', directory: root }]);
    const ctx = new HttpContext(
      new Request('http://localhost/assets/app.css', { method: 'HEAD' }),
      new Application(),
    );
    const response = await middleware(ctx, async () => new Response('not found', { status: 404 }));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/css');
    expect(await response.text()).toBe('');
  });

  it.skipIf(process.platform === 'win32')('does not follow a symlink outside the configured root', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'quoravel-static-'));
    directories.push(parent);
    const root = join(parent, 'public');
    const outside = join(parent, 'private.txt');
    await import('node:fs/promises').then(({ mkdir }) => mkdir(root));
    await writeFile(outside, 'private secret');
    await symlink(outside, join(root, 'leak.txt'));

    const middleware = staticFiles([{ prefix: '/assets', directory: root }]);
    const ctx = new HttpContext(new Request('http://localhost/assets/leak.txt'), new Application());
    const response = await middleware(ctx, async () => new Response('not found', { status: 404 }));

    expect(await realpath(root)).not.toBe(await realpath(outside));
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('not found');
  });
});
