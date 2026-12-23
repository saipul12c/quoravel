#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const shouldInstall = args.includes('--install');
const targetArg = args.find((arg) => !arg.startsWith('-')) ?? '.';
const target = resolve(process.cwd(), targetArg);

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function installDependencies() {
  const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';

  await new Promise((resolvePromise, reject) => {
    const child = spawn(command, ['install'], {
      cwd: target,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`npm install gagal (exit ${code}).`));
    });
  });
}

try {
  const ownManifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const version = ownManifest.version;

  await mkdir(target, { recursive: true });
  const manifestPath = join(target, 'package.json');

  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code !== 'ENOENT') throw error;
    manifest = { name: 'quoravel-project', private: true, type: 'module' };
  }

  manifest.devDependencies = {
    ...(manifest.devDependencies ?? {}),
    '@quoravel/cli': version,
  };

  // Skrip yang sudah ada tidak ditimpa.
  manifest.scripts = {
    dev: 'quora dev',
    build: 'quora build',
    migrate: 'quora migrate',
    ...(manifest.scripts ?? {}),
  };

  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`\n✔ @quoravel/cli@${version} ditambahkan ke ${manifestPath}\n`);

  if (shouldInstall) {
    await installDependencies();
    console.log('✔ Dependensi terpasang. Jalankan: npx quora --help');
  } else {
    console.log('Langkah berikutnya:');
    console.log('  npm install');
    console.log('  npx quora --help\n');
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
