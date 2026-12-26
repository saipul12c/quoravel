import { readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const packageDirectory = resolve(process.cwd());
const packageRelativePath = relative(root, packageDirectory).split(sep).join('/');
if (!packageRelativePath.startsWith('packages/')) {
  throw new Error(`prepare-package harus dijalankan dari direktori packages/*, menerima: ${packageDirectory}`);
}

const rootManifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const manifestPath = join(packageDirectory, 'package.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const version = rootManifest.version;

if (!/^0\.\d+\.\d+-beta\.\d+$/.test(version)) {
  throw new Error(`Versi workspace bukan beta yang valid: ${version}`);
}

const sections = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const unresolved = [];
for (const section of sections) {
  for (const [name, range] of Object.entries(manifest[section] ?? {})) {
    if (typeof range !== 'string' || !range.startsWith('workspace:')) continue;

    const protocol = range.slice('workspace:'.length);
    if (protocol === '*' || protocol === '') {
      manifest[section][name] = version;
    } else if (protocol === '^') {
      manifest[section][name] = `^${version}`;
    } else if (protocol === '~') {
      manifest[section][name] = `~${version}`;
    } else {
      unresolved.push(`${section}.${name}=${range}`);
    }
  }
}

if (unresolved.length > 0) {
  throw new Error(`Workspace protocol tidak dikenal pada paket ${manifest.name}: ${unresolved.join(', ')}`);
}

const remaining = sections.flatMap((section) =>
  Object.entries(manifest[section] ?? {})
    .filter(([, range]) => typeof range === 'string' && range.startsWith('workspace:'))
    .map(([name]) => `${section}.${name}`),
);
if (remaining.length > 0) {
  throw new Error(`Manifest paket masih mengandung workspace protocol: ${remaining.join(', ')}`);
}

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`Manifest ${manifest.name} disiapkan untuk publikasi versi ${version} tanpa workspace protocol.`);
