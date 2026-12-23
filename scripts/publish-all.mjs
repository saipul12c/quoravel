import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Publishes every workspace package in dependency order.
 *
 * Versions that already exist in the registry are skipped, so a release that
 * failed halfway can be resumed by re-running this script after fixing the
 * cause (npm never allows overwriting a published version).
 */
const packagesDirectory = join(process.cwd(), 'packages');
const shell = process.platform === 'win32';

const packages = readdirSync(packagesDirectory, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => {
    const directory = join(packagesDirectory, entry.name);
    const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
    return { directory, name: manifest.name, version: manifest.version, manifest };
  });

const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));

// DFS topological sort: dependencies are pushed before their dependents.
const visited = new Set();
const visiting = new Set();
const order = [];

function visit(pkg) {
  if (visited.has(pkg.name)) return;
  if (visiting.has(pkg.name)) {
    throw new Error(`Siklus dependensi terdeteksi pada ${pkg.name}.`);
  }

  visiting.add(pkg.name);
  const dependencies = {
    ...pkg.manifest.dependencies,
    ...pkg.manifest.peerDependencies,
  };
  for (const dependency of Object.keys(dependencies)) {
    const dependencyPackage = byName.get(dependency);
    if (dependencyPackage) visit(dependencyPackage);
  }
  visiting.delete(pkg.name);
  visited.add(pkg.name);
  order.push(pkg);
}

for (const pkg of packages) visit(pkg);

function alreadyPublished(pkg) {
  const result = spawnSync('npm', ['view', `${pkg.name}@${pkg.version}`, 'version'], {
    encoding: 'utf8',
    shell,
  });
  return result.status === 0 && (result.stdout ?? '').trim() === pkg.version;
}

for (const pkg of order) {
  if (alreadyPublished(pkg)) {
    console.log(`↷ ${pkg.name}@${pkg.version} sudah ada di registry, dilewati.`);
    continue;
  }

  console.log(`→ Menerbitkan ${pkg.name}@${pkg.version}`);
  const result = spawnSync('npm', ['publish', '--access', 'public', '--tag', 'beta'], {
    cwd: pkg.directory,
    stdio: 'inherit',
    shell,
  });

  if (result.status !== 0) {
    console.error(`✘ Publikasi ${pkg.name} gagal (exit ${result.status ?? 'unknown'}).`);
    process.exit(result.status ?? 1);
  }
}

console.log(`✔ Selesai: ${order.length} paket diperiksa.`);
