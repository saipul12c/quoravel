import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

async function readManifest(path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
}

describe('starter package integrity', () => {
  it('keeps all starter workspace dependencies resolvable and versions aligned', async () => {
    const rootManifest = await readManifest(join(root, 'package.json'));
    const version = rootManifest.version;
    const packageDirectories = await readdir(join(root, 'packages'), { withFileTypes: true });
    const packageNames = new Set<string>();

    for (const directory of packageDirectories) {
      if (!directory.isDirectory()) continue;
      try {
        const manifest = await readManifest(join(root, 'packages', directory.name, 'package.json'));
        if (typeof manifest.name === 'string') packageNames.add(manifest.name);
      } catch {
        // Non-package folders are not workspace packages.
      }
    }

    const starterDirectories = (await readdir(join(root, 'starters'), { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    expect(starterDirectories).toHaveLength(10);

    for (const starter of starterDirectories) {
      const directory = join(root, 'starters', starter);
      const manifest = await readManifest(join(directory, 'package.json'));
      expect(manifest.version, starter).toBe(version);

      const dependencies = {
        ...(manifest.dependencies as Record<string, string> | undefined),
        ...(manifest.devDependencies as Record<string, string> | undefined),
        ...(manifest.optionalDependencies as Record<string, string> | undefined),
      };

      for (const [name, range] of Object.entries(dependencies)) {
        if (!name.startsWith('@quoravel/')) continue;
        expect(packageNames.has(name), `${starter} depends on missing workspace package ${name}`).toBe(true);
        if (range.startsWith('workspace:')) {
          expect(range, `${starter}: ${name}`).toBe('workspace:*');
        }
      }

      for (const script of ['dev', 'build', 'start']) {
        expect(typeof (manifest.scripts as Record<string, string> | undefined)?.[script],
          `${starter} is missing the ${script} script`).toBe('string');
      }
    }
  });
});


describe('API starter mutation protection', () => {
  it('requires authentication and rate limiting on every mutating route', async () => {
    const routes = await readFile(join(root, 'starters', 'api-app', 'routes', 'api.ts'), 'utf8');
    const routeLines = routes.split('\n');

    for (const method of ['post', 'put', 'patch', 'delete']) {
      const route = routeLines.find((line) => line.trimStart().startsWith(`router.${method}(`));
      expect(route, `${method.toUpperCase()} route must be registered`).toBeDefined();
      expect(route).toContain('rateLimit({ limit: 30 })');
      expect(route).toContain('requireToken');
    }
  });
});


describe('generator package inventory', () => {
  it('keeps every create-quoravel generator wired to a real starter and scaffold runtime', async () => {
    const packageDirectories = (await readdir(join(root, 'packages'), { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && entry.name.startsWith('create-quoravel-') && entry.name !== 'create-quoravel-cli')
      .map((entry) => entry.name)
      .sort();
    const starterDirectories = new Set(
      (await readdir(join(root, 'starters'), { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name),
    );

    expect(packageDirectories).toHaveLength(109);

    for (const directory of packageDirectories) {
      const packageRoot = join(root, 'packages', directory);
      const manifest = await readManifest(join(packageRoot, 'package.json'));
      const binPath = join(packageRoot, 'bin', 'index.js');
      const binSource = await readFile(binPath, 'utf8');
      const starter = binSource.match(/starterName:\s*['"]([^'"]+)['"]/)?.[1];

      expect(manifest.name, directory).toBe(directory);
      const dependencies = {
        ...(manifest.dependencies as Record<string, string> | undefined),
        ...(manifest.devDependencies as Record<string, string> | undefined),
        ...(manifest.optionalDependencies as Record<string, string> | undefined),
        ...(manifest.peerDependencies as Record<string, string> | undefined),
      };
      expect(dependencies, directory).toHaveProperty('create-quoravel');
      expect(starter, directory).toBeDefined();
      expect(starterDirectories.has(starter!), `${directory} references missing starter ${starter}`).toBe(true);
      expect(manifest.scripts, directory).toHaveProperty('prepack');
      expect((manifest.scripts as Record<string, string>).prepack).toContain('prepare-package.mjs');
    }
  });
});
