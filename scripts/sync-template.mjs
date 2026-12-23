import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const rootPackage = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const version = rootPackage.version;

if (!/^0\.\d+\.\d+-beta\.\d+$/.test(version)) {
  throw new Error(`Versi workspace tidak valid untuk template beta: ${version}`);
}

/**
 * Setiap starter disalin ke folder `template/` milik paket create-* yang
 * mendistribusikannya. `default-app` juga dipakai oleh CLI (`quora new`).
 */
const mappings = [
  { starter: 'default-app', targets: ['packages/cli', 'packages/create-quoravel'] },
  { starter: 'frontend-app', targets: ['packages/create-quoravel-frontend'] },
  { starter: 'backend-app', targets: ['packages/create-quoravel-backend'] },
  { starter: 'admin-app', targets: ['packages/create-quoravel-admin'] },
  { starter: 'auth-app', targets: ['packages/create-quoravel-auth'] },
  { starter: 'api-app', targets: ['packages/create-quoravel-api'] },
  { starter: 'saas-app', targets: ['packages/create-quoravel-saas'] },
  { starter: 'ecommerce-app', targets: ['packages/create-quoravel-ecommerce'] },
  { starter: 'blog-app', targets: ['packages/create-quoravel-blog'] },
  { starter: 'telwincss-app', targets: ['packages/create-quoravel-telwincss'] },
];

const ignored = new Set(['node_modules', 'dist', '.quoravel', '.env', 'database.sqlite']);
const currentPackage = process.cwd().replaceAll('\\\\', '/');
const packageRoot = root.replaceAll('\\\\', '/');
const currentRelative = currentPackage.startsWith(`${packageRoot}/`)
  ? currentPackage.slice(packageRoot.length + 1)
  : null;

for (const { starter, targets } of mappings) {
  const starterDirectory = join(root, 'starters', starter);

  for (const targetPackage of targets) {
    if (currentRelative && currentRelative !== targetPackage) continue;
    const target = join(root, targetPackage, 'template');

    await rm(target, { recursive: true, force: true });
    await cp(starterDirectory, target, {
      recursive: true,
      filter: (source) => !ignored.has(source.split(/[\\/]/).pop() ?? ''),
    });

    const manifestPath = join(target, 'package.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

    for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      for (const [name, range] of Object.entries(manifest[section] ?? {})) {
        if (typeof range === 'string' && range.startsWith('workspace:')) {
          manifest[section][name] = version;
        }
      }
    }

    const remaining = ['dependencies', 'devDependencies', 'optionalDependencies']
      .flatMap((section) => Object.entries(manifest[section] ?? {}))
      .filter(([, range]) => typeof range === 'string' && range.startsWith('workspace:'));
    if (remaining.length > 0) {
      throw new Error(
        `Template ${target} masih mengandung workspace protocol: ${remaining.map(([name]) => name).join(', ')}`,
      );
    }

    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    console.log(`Templat disalin dan dependensi diselaraskan ke ${version}: ${target}`);
  }
}
