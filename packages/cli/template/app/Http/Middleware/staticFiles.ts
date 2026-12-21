import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import type { Middleware } from '@quoravel/contracts';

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

export interface StaticRoot {
  prefix: string;
  directory: string;
}

/** Serves static files from one or more directories under URL prefixes. */
export function staticFiles(roots: StaticRoot[]): Middleware {
  return async (ctx, next) => {
    if (ctx.request.method !== 'GET' && ctx.request.method !== 'HEAD') return next();

    const pathname = decodeURIComponent(new URL(ctx.request.url).pathname);

    for (const root of roots) {
      if (!pathname.startsWith(`${root.prefix}/`)) continue;
      const relative = pathname.slice(root.prefix.length + 1);
      const base = normalize(root.directory);
      const filePath = normalize(join(base, relative));

      if (filePath !== base && !filePath.startsWith(base + sep)) continue;

      try {
        const info = await stat(filePath);
        if (!info.isFile()) continue;
        const body = await readFile(filePath);
        return new Response(body, {
          headers: {
            'content-type': MIME[extname(filePath)] ?? 'application/octet-stream',
            'cache-control':
              process.env.APP_ENV === 'production'
                ? 'public, max-age=31536000, immutable'
                : 'no-cache',
          },
        });
      } catch {
        // try the next root
      }
    }

    return next();
  };
}
