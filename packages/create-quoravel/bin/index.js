#!/usr/bin/env node
import { access, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const IGNORED = new Set(['node_modules', 'dist', '.quoravel', '.env', 'database.sqlite']);
const BETA_VERSION = '^0.2.0-beta.1';
const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const targetName = args.find((arg) => !arg.startsWith('-'));
const shouldInstall = args.includes('--install');

if (!targetName) {
  console.error('Penggunaan: npx create-quoravel@beta <nama-app> [--install]');
  process.exit(1);
}

const target = resolve(process.cwd(), targetName);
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
pkg.name = basename(target).toLowerCase().replace(/[^a-z0-9-_]/g, '-');

for (const section of ['dependencies', 'devDependencies']) {
  for (const [dependency, version] of Object.entries(pkg[section] ?? {})) {
    if (String(version).startsWith('workspace:')) pkg[section][dependency] = BETA_VERSION;
  }
}
await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

try {
  const env = await readFile(join(target, '.env.example'), 'utf8');
  await writeFile(join(target, '.env'), env.replace(/APP_KEY=.*/g, ''), 'utf8');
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
      child = spawn(command, ['install'], { cwd: target, stdio: 'inherit' });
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
