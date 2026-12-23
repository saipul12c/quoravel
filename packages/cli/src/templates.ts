import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathExists } from './fs-utils.js';

/**
 * Finds the starter template: bundled `template/` in the published package,
 * or the monorepo `starters/default-app` during development.
 */
export async function locateStarter(): Promise<string | null> {
  const packageRoot = fileURLToPath(new URL('..', import.meta.url));
  // In the monorepo, the canonical starter is the source of truth. The
  // bundled template is refreshed by prepack and may be stale between packs.
  // In a published install the workspace path does not exist, so fall back to
  // the template shipped inside this package.
  const candidates = [
    join(packageRoot, '..', '..', 'starters', 'default-app'),
    join(packageRoot, 'template'),
  ];

  for (const candidate of candidates) {
    if (await pathExists(join(candidate, 'package.json'))) return candidate;
  }
  return null;
}
