import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const rootPackage = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const version = rootPackage.version;

if (!/^0\.\d+\.\d+-beta\.\d+$/.test(version)) {
  throw new Error(`Versi workspace tidak valid untuk template beta: ${version}`);
}

const starter = join(root, 'starters', 'default-app');
const targets = [join(root, 'packages', 'cli', 'template'), join(root, 'packages', 'create-quoravel', 'template')];
const ignored = new Set(['node_modules', 'dist', '.quoravel', '.env', 'database.sqlite']);

for (const target of targets) {
  await rm(target, { recursive: true, force: true });
  await cp(starter, target, {
    recursive: true,
    filter: (source) => !ignored.has(source.split(/[\\\\/]/).pop() ?? ''),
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
    throw new Error(`Template ${target} masih mengandung workspace protocol: ${remaining.map(([name]) => name).join(', ')}`);
  }
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\\n`, 'utf8');
  console.log(`Templat disalin dan dependensi diselaraskan ke ${version}: ${target}`);
}
