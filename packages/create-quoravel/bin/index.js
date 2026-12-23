#!/usr/bin/env node
import { access, cp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve, sep, join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const IGNORED = new Set(['node_modules', 'dist', '.quoravel', '.env', 'database.sqlite']);
const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const targetName = args.find((arg) => !arg.startsWith('-'));
const shouldInstall = args.includes('--install');

if (!targetName) {
  console.error('Penggunaan: npx create-quoravel@beta <nama-app> [--install]');
  process.exit(1);
}

const cwd = await realpath(process.cwd());
if (isAbsolute(targetName) || targetName.split(/[\\/]/).includes('..')) {
  console.error('Nama/path proyek tidak boleh berupa path absolut atau keluar dari direktori kerja.');
  process.exit(1);
}

const target = resolve(cwd, targetName);
const targetRelative = relative(cwd, target);
if (!targetRelative || targetRelative === '..' || targetRelative.startsWith(`..${sep}`) || isAbsolute(targetRelative)) {
  console.error('Lokasi proyek harus berada di dalam direktori kerja saat ini.');
  process.exit(1);
}

try {
  const realParent = await realpath(dirname(target));
  const parentRelative = relative(cwd, realParent);
  if (parentRelative === '..' || parentRelative.startsWith(`..${sep}`) || isAbsolute(parentRelative)) {
    console.error('Direktori induk proyek mengarah ke luar direktori kerja.');
    process.exit(1);
  }
} catch (error) {
  console.error(`Direktori induk proyek harus sudah tersedia: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

try {
  await access(target);
  console.error(`Direktori "${target}" sudah ada.`);
  process.exit(1);
} catch (error) {
  if (error && typeof error === 'object' && 'code' in error && error.code !== 'ENOENT') throw error;
}

let template = null;
for (const candidate of [join(packageRoot, 'template'), join(packageRoot, '..', '..', 'starters', 'default-app')]) {
  try {
    await access(join(candidate, 'package.json'));
    template = candidate;
    break;
  } catch {
    // try next
  }
}

if (!template) {
  console.error('Templat starter tidak ditemukan pada paket ini.');
  process.exit(1);
}

await mkdir(target, { recursive: true });
await cp(template, target, {
  recursive: true,
  filter: (source) => !IGNORED.has(basename(source)),
});

const pkgPath = join(target, 'package.json');
const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
const ownManifest = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
const releaseVersion = ownManifest.version;
if (typeof releaseVersion !== 'string' || !/^0\.\d+\.\d+-beta\.\d+$/.test(releaseVersion)) {
  throw new Error(`Versi create-quoravel tidak valid untuk scaffold beta: ${String(releaseVersion)}`);
}
pkg.name = basename(target).toLowerCase().replace(/[^a-z0-9-_]/g, '-');

for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
  for (const [dependency, version] of Object.entries(pkg[section] ?? {})) {
    if (typeof version === 'string' && version.startsWith('workspace:')) {
      pkg[section][dependency] = releaseVersion;
    }
  }
}
const unresolved = ['dependencies', 'devDependencies', 'optionalDependencies']
  .flatMap((section) => Object.entries(pkg[section] ?? {}))
  .filter(([, version]) => typeof version === 'string' && version.startsWith('workspace:'));
if (unresolved.length > 0) {
  throw new Error(`Templat masih memiliki workspace protocol: ${unresolved.map(([name]) => name).join(', ')}`);
}
await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

try {
  const env = await readFile(join(target, '.env.example'), 'utf8');
  await writeFile(join(target, '.env'), env.replace(/^APP_KEY=.*$/gm, 'APP_KEY='), 'utf8');
} catch (error) {
  if (error && typeof error === 'object' && 'code' in error && error.code !== 'ENOENT') throw error;
}

console.log(`\n✔ Proyek "${pkg.name}" dibuat di ${target}\n`);
console.log('Langkah berikutnya:');
console.log(`  cd ${targetName}`);
console.log('  npm install');
console.log('  npx quora migrate');
console.log('  npx quora dev\n');

if (shouldInstall) {
  const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const code = await new Promise((resolvePromise) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolvePromise(value);
    };
    let child;
    try {
      child = spawn(command, ['install'], { cwd: target, stdio: 'inherit', shell: process.platform === 'win32' });
    } catch (error) {
      console.error(`Gagal menjalankan ${command}: ${error.message}`);
      finish(1);
      return;
    }
    child.once('error', (error) => {
      console.error(`Gagal menjalankan ${command}: ${error.message}`);
      finish(1);
    });
    child.once('exit', (exitCode) => finish(exitCode ?? 1));
  });
  if (code !== 0) process.exit(code);
  console.log('✔ Dependensi terpasang.');
}
