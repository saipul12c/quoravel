import { access } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [
  resolve(appRoot, '../../packages/cli/dist/bin.js'),
  resolve(appRoot, 'node_modules/@quoravel/cli/dist/bin.js'),
];

let cliPath;
for (const candidate of candidates) {
  try {
    await access(candidate);
    cliPath = candidate;
    break;
  } catch {
    // Try the installed package when running outside the Quoravel monorepo.
  }
}

if (!cliPath) {
  console.error(
    'CLI Quoravel tidak ditemukan. Pastikan dependensi @quoravel/cli sudah dipasang dan paket sudah dibangun.',
  );
  process.exitCode = 1;
} else {
  const child = spawn(process.execPath, [cliPath, ...process.argv.slice(2)], {
    cwd: appRoot,
    stdio: 'inherit',
  });

  child.once('error', (error) => {
    console.error(`Gagal menjalankan CLI Quoravel: ${error.message}`);
    process.exitCode = 1;
  });
  child.once('exit', (code) => {
    process.exitCode = code ?? 1;
  });
}
