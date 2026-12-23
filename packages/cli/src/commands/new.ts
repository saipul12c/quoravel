import { basename, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { flagBool } from '../args.js';
import type { ParsedArgs } from '../args.js';
import { copyDir, findUp, pathExists, readJson, writeJson } from '../fs-utils.js';
import { locateStarter } from '../templates.js';

const BETA_VERSION = '^0.1.0-beta.1';

interface PackageJson {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

/**
 * `quora new <app>`: copies the starter template, renames the package and,
 * outside the monorepo, rewrites `workspace:*` deps to the published beta
 * version. Dependencies are only installed with `--install`.
 */
export async function newCommand(args: ParsedArgs): Promise<number> {
  const name = args.positionals[0];
  if (!name) {
    console.error('Penggunaan: quora new <app> [--install]');
    return 1;
  }

  const target = resolve(process.cwd(), name);
  if (await pathExists(target)) {
    console.error(`Direktori "${target}" sudah ada.`);
    return 1;
  }

  const starter = await locateStarter();
  if (!starter) {
    console.error('Templat starter tidak ditemukan. Jalankan "pnpm build" di monorepo atau pasang create-quoravel.');
    return 1;
  }

  console.log(`Membuat proyek "${name}" dari ${starter} ...`);
  await copyDir(starter, target, { ignore: ['node_modules', 'dist', '.quoravel', '.env', 'database.sqlite'] });

  const pkgPath = join(target, 'package.json');
  const pkg = await readJson<PackageJson>(pkgPath);
  pkg.name = basename(target)
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-');

  const inMonorepo = (await findUp(target, 'pnpm-workspace.yaml')) !== null;
  const installCommand = inMonorepo ? 'pnpm' : 'npm';
  if (!inMonorepo) {
    for (const section of ['dependencies', 'devDependencies'] as const) {
      const deps = pkg[section];
      if (!deps) continue;
      for (const [dep, version] of Object.entries(deps)) {
        if (version.startsWith('workspace:')) deps[dep] = BETA_VERSION;
      }
    }
  }
  await writeJson(pkgPath, pkg);

  // A fresh project should not inherit the starter .env secrets.
  const envExample = join(target, '.env.example');
  if (await pathExists(envExample)) {
    const env = await readFile(envExample, 'utf8');
    await writeFile(join(target, '.env'), env.replace(/APP_KEY=.*/g, ''), 'utf8');
  }

  console.log(`\n✔ Proyek dibuat di ${target}\n`);
  console.log('Langkah berikutnya:');
  console.log(`  cd ${name}`);
  console.log(`  ${installCommand} install`);
  console.log('  npx quora migrate');
  console.log('  npx quora dev\n');

  if (flagBool(args, 'install')) {
    console.log('Memasang dependensi ...');
    const code = await new Promise<number>((resolvePromise) => {
      const child = spawn(installCommand, ['install'], { cwd: target, stdio: 'inherit', shell: true });
      child.once('error', (error) => {
        console.error(`Gagal menjalankan ${installCommand}: ${error.message}`);
        resolvePromise(1);
      });
      child.once('exit', (exitCode) => resolvePromise(exitCode ?? 1));
    });
    if (code !== 0) return code;
    console.log('✔ Dependensi terpasang.');
  }

  return 0;
}
