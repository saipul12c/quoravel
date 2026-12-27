import { readFile, readdir, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packageRoot = join(root, 'packages');
const directories = (await readdir(packageRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => join(packageRoot, entry.name));

const packages = [];
for (const directory of directories) {
  let manifest;
  try {
    manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') continue;
    throw error;
  }
  if (manifest.name?.startsWith('@quoravel/') && manifest.private !== true) {
    packages.push({ directory, manifest });
  }
}
packages.sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));

if (packages.length !== 128) {
  throw new Error(`Inventaris runtime berubah: ditemukan ${packages.length} paket @quoravel/*; baseline yang diharapkan 128. Perbarui audit secara eksplisit jika jumlah paket memang berubah.`);
}

function collectTargets(value, result = { import: [], moduleSync: [], require: [], types: [], default: [] }, condition = 'default') {
  if (typeof value === 'string') {
    if (condition in result) result[condition].push(value);
    return result;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectTargets(item, result, condition);
    return result;
  }
  if (!value || typeof value !== 'object') return result;
  for (const [key, child] of Object.entries(value)) {
    const next = key === 'module-sync' ? 'moduleSync' : ['import', 'require', 'types', 'default'].includes(key) ? key : condition;
    collectTargets(child, result, next);
  }
  return result;
}

function publicExports(manifest) {
  const field = manifest.exports;
  if (typeof field === 'string' || Array.isArray(field)) return [['.', field]];
  if (!field || typeof field !== 'object') return [['.', manifest.main ?? manifest.module ?? null]];
  const entries = Object.entries(field);
  return entries.some(([key]) => key.startsWith('.'))
    ? entries.filter(([key]) => key !== './package.json')
    : [['.', field]];
}

const failures = [];
const supportedEntrypoints = { moduleSync: [], require: [] };
const stats = { packages: packages.length, entrypoints: 0, moduleSync: 0, require: 0, esmOnly: 0, importPassed: 0, requirePassed: 0 };
for (const { directory, manifest } of packages) {
  const exports = publicExports(manifest);
  const requireFromPackage = createRequire(join(directory, 'package.json'));
  for (const [subpath, value] of exports) {
    stats.entrypoints++;
    const targets = collectTargets(value);
    const importTarget = targets.import[0] ?? targets.moduleSync[0] ?? targets.default[0] ?? targets.require[0];
    const syncTarget = targets.moduleSync[0];
    const requireTarget = targets.require[0];
    const entryName = subpath === '.' ? manifest.name : manifest.name + subpath.slice(1);

    if (typeof importTarget !== 'string' || !importTarget.startsWith('.')) {
      failures.push(`${entryName}: tidak memiliki target ESM lokal yang dapat diverifikasi`);
      continue;
    }
    const importPath = resolve(directory, importTarget);
    try {
      await access(importPath, constants.R_OK);
      await import(pathToFileURL(importPath).href);
      stats.importPassed++;
    } catch (error) {
      failures.push(`${entryName} import: ${error.code ?? error.name}: ${error.message}`);
      continue;
    }

    // module-sync is the Node condition for synchronous ESM graphs consumed
    // through require(). A dedicated CommonJS target is also supported.
    const cjsTarget = requireTarget ?? syncTarget;
    if (!cjsTarget) {
      stats.esmOnly++;
      continue;
    }
    if (!cjsTarget.startsWith('.')) {
      failures.push(`${entryName}: target require/module-sync bukan path lokal`);
      continue;
    }
    const cjsPath = resolve(directory, cjsTarget);
    try {
      await access(cjsPath, constants.R_OK);
      if (requireTarget) {
        stats.require++;
        supportedEntrypoints.require.push(entryName);
      } else {
        stats.moduleSync++;
        supportedEntrypoints.moduleSync.push(entryName);
      }
      const loaded = requireFromPackage(entryName);
      if (!loaded || (typeof loaded !== 'object' && typeof loaded !== 'function')) {
        throw new TypeError('require() menghasilkan nilai yang tidak valid');
      }
      stats.requirePassed++;
    } catch (error) {
      failures.push(`${entryName} require: ${error.code ?? error.name}: ${error.message}`);
    }
  }
}

console.log('Quoravel module compatibility audit');
console.log(JSON.stringify({ ...stats, moduleSyncEntrypoints: supportedEntrypoints.moduleSync, requireEntrypoints: supportedEntrypoints.require }, null, 2));
if (failures.length) {
  console.error(`\n${failures.length} kegagalan:`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log('\nSemua target ESM berhasil di-import; semua entrypoint yang menyatakan require/module-sync berhasil di-load oleh require().');
}
