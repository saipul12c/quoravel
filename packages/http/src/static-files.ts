import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, join, normalize, relative as relativePath, sep } from 'node:path';
import type { Middleware } from '@quoravel/contracts';
import { getApplicationEnvironment } from '@quoravel/core';

const MIME: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** Nama berkas ber-hash dari bundler (mis. `client-AI757SGE.js`). */
const HASHED_ASSET = /-[A-Z0-9]{8}\.[a-z0-9]+$/;

export interface StaticRoot {
  prefix: string;
  directory: string;
}

/**
 * Serves static files from one or more directories under URL prefixes.
 * Symlinks are resolved before the containment check.
 */
export function staticFiles(roots: StaticRoot[]): Middleware {
  return async (ctx, next) => {
    if (ctx.request.method !== 'GET' && ctx.request.method !== 'HEAD') return next();

    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(ctx.request.url).pathname);
    } catch {
      return new Response('Bad Request', {
        status: 400,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }

    for (const root of roots) {
      const prefix = root.prefix === '/' ? '' : root.prefix.replace(/\/+$/, '');
      if (!pathname.startsWith(`${prefix}/`)) continue;

      const relative = pathname.slice(prefix.length + 1);
      try {
        const base = await realpath(root.directory);
        const candidate = normalize(join(base, relative));
        const filePath = await realpath(candidate);
        const rel = relativePath(base, filePath);
        if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) continue;

        const info = await stat(filePath);
        if (!info.isFile()) continue;

        const body = await readFile(filePath);
        const production = getApplicationEnvironment() === 'production';
        const cacheControl = !production
          ? 'no-cache'
          : HASHED_ASSET.test(filePath)
            ? 'public, max-age=31536000, immutable'
            : 'public, max-age=300';

        return new Response(ctx.request.method === 'HEAD' ? null : body, {
          headers: {
            'content-type': MIME[extname(filePath)] ?? 'application/octet-stream',
            'cache-control': cacheControl,
          },
        });
      } catch {
        // Coba root berikutnya.
      }
    }

    return next();
  };
}
