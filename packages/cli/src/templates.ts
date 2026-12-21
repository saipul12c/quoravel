import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathExists } from './fs-utils.js';

/**
 * Finds the starter template: bundled `template/` in the published package,
 * or the monorepo `starters/default-app` during development.
 */
export async function locateStarter(): Promise<string | null> {
  const packageRoot = fileURLToPath(new URL('..', import.meta.url));
  const candidates = [
    join(packageRoot, 'template'),
    join(packageRoot, '..', '..', 'starters', 'default-app'),
  ];

  for (const candidate of candidates) {
    if (await pathExists(join(candidate, 'package.json'))) return candidate;
  }
  return null;
}
