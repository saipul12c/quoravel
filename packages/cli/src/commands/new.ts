import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { realpath, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { flagBool } from '../args.js';
import type { ParsedArgs } from '../args.js';
import { copyDir, findUp, pathExists, readJson, writeJson } from '../fs-utils.js';
import { locateStarter } from '../templates.js';

interface PackageJson {
  name?: string;
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  [key: string]: unknown;
}

function isWithin(parent: string, candidate: string): boolean {
  const rel = relative(parent, candidate);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

async function isWorkspaceTarget(target: string): Promise<boolean> {
  const workspaceRoot = await findUp(target, 'pnpm-workspace.yaml');
  if (!workspaceRoot) return false;

  const workspaceConfig = await readFile(join(workspaceRoot, 'pnpm-workspace.yaml'), 'utf8');
  const targetSegments = relative(workspaceRoot, target).split(sep).filter(Boolean);

  // pnpm-workspace.yaml uses simple one-segment globs such as packages/*
  // and starters/*. Only preserve workspace: ranges when the generated
  // directory actually matches one of the configured package patterns.
  const patterns = workspaceConfig
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*-\s*['"]?([^'"\s#]+)['"]?\s*(?:#.*)?$/)?.[1])
    .filter((pattern): pattern is string => typeof pattern === 'string' && !pattern.startsWith('!'));

  return patterns.some((pattern) => {
    const patternSegments = pattern.split('/').filter(Boolean);
    return patternSegments.length === targetSegments.length &&
      patternSegments.every((segment, index) => segment === '*' || segment === targetSegments[index]);
  });
}

async function readCliManifest(): Promise<PackageJson> {
  const moduleDirectory = dirname(fileURLToPath(import.meta.url));
  for (const path of [join(moduleDirectory, '..', 'package.json'), join(moduleDirectory, '..', '..', 'package.json')]) {
    try {
      const manifest = await readJson<PackageJson>(path);
      if (manifest.name === '@quoravel/cli') return manifest;
    } catch {
      // Try the next location: source files and bundled dist files have different depths.
    }
  }
  throw new Error('Manifest paket @quoravel/cli tidak ditemukan.');
}

/**
 * `quora new <app>`: copies the starter template, renames the package and
 * rewrites workspace dependencies unless the target matches an actual
 * pnpm-workspace.yaml package pattern. Dependencies are only installed with
 * `--install`.
 */
export async function newCommand(args: ParsedArgs): Promise<number> {
  const name = args.positionals[0];
  if (!name) {
    console.error('Penggunaan: quora new <app> [--install]');
    return 1;
  }

  const cwd = await realpath(process.cwd());
  if (isAbsolute(name) || name.split(/[\\/]/).includes('..')) {
    console.error('Nama/path proyek tidak boleh berupa path absolut atau keluar dari direktori kerja.');
    return 1;
  }

  const target = resolve(cwd, name);
  if (!isWithin(cwd, target)) {
    console.error('Lokasi proyek harus berada di dalam direktori kerja saat ini.');
    return 1;
  }
  try {
    const realParent = await realpath(dirname(target));
    if (!isWithin(cwd, realParent) && realParent !== cwd) {
      console.error('Direktori induk proyek mengarah ke luar direktori kerja.');
      return 1;
    }
  } catch (error) {
    console.error(`Direktori induk proyek harus sudah tersedia: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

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

  const inWorkspace = await isWorkspaceTarget(target);
  const installCommand = inWorkspace ? 'pnpm' : 'npm';
  if (!inWorkspace) {
    const ownManifest = await readCliManifest();
    const releaseVersion = ownManifest.version;
    if (!releaseVersion || !/^0\.\d+\.\d+-beta\.\d+$/.test(releaseVersion)) {
      throw new Error(`Versi CLI tidak valid untuk scaffold beta: ${releaseVersion ?? 'tidak tersedia'}`);
    }
    for (const section of ['dependencies', 'devDependencies', 'optionalDependencies'] as const) {
      const deps = pkg[section];
      if (!deps) continue;
      for (const [dep, version] of Object.entries(deps)) {
        if (version.startsWith('workspace:')) deps[dep] = releaseVersion;
      }
    }
    const unresolved = (['dependencies', 'devDependencies', 'optionalDependencies'] as const).flatMap((section) =>
      Object.entries(pkg[section] ?? {}).filter(([, version]) => version.startsWith('workspace:')),
    );
    if (unresolved.length > 0) {
      throw new Error(`Templat masih memiliki workspace protocol: ${unresolved.map(([dep]) => dep).join(', ')}`);
    }
  }
  await writeJson(pkgPath, pkg);

  // A fresh project should not inherit the starter .env secrets.
  const envExample = join(target, '.env.example');
  if (await pathExists(envExample)) {
    const env = await readFile(envExample, 'utf8');
    await writeFile(join(target, '.env'), env.replace(/^APP_KEY=.*$/gm, 'APP_KEY='), 'utf8');
  }

  console.log(`\n✔ Proyek dibuat di ${target}\n`);
  console.log('Langkah berikutnya:');
  console.log(`  cd ${name}`);
  console.log(`  ${installCommand} install`);
  console.log('  npx quora migrate');
  console.log('  npx quora dev\n');

  if (flagBool(args, 'install')) {
    console.log('Memasang dependensi ...');
    const command = process.platform === 'win32' ? (installCommand === 'pnpm' ? 'pnpm.cmd' : 'npm.cmd') : installCommand;
    const code = await new Promise<number>((resolvePromise) => {
      const child = spawn(command, ['install'], { cwd: target, stdio: 'inherit', shell: process.platform === 'win32' });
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
