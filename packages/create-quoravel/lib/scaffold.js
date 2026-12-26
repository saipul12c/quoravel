import { access, cp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const IGNORED = new Set(['node_modules', 'dist', '.quoravel', '.env', 'database.sqlite']);

export class ScaffoldError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ScaffoldError';
  }
}

function parseArgs(args) {
  const frontend = args.includes('--frontend');
  const backend = args.includes('--backend');
  if (frontend && backend) {
    throw new ScaffoldError('Pilih salah satu: --frontend atau --backend.');
  }

  return {
    targetName: args.find((arg) => !arg.startsWith('-')),
    shouldInstall: args.includes('--install'),
    stack: frontend ? 'frontend' : backend ? 'backend' : 'full',
  };
}

/** Resolves and validates the target directory (must stay inside cwd). */
async function resolveTarget(targetName) {
  const cwd = await realpath(process.cwd());

  if (isAbsolute(targetName) || targetName.split(/[\\/]/).includes('..')) {
    throw new ScaffoldError(
      'Nama/path proyek tidak boleh berupa path absolut atau keluar dari direktori kerja.',
    );
  }

  const target = resolve(cwd, targetName);
  const targetRelative = relative(cwd, target);
  if (!targetRelative || targetRelative === '..' || targetRelative.startsWith(`..${sep}`) || isAbsolute(targetRelative)) {
    throw new ScaffoldError('Lokasi proyek harus berada di dalam direktori kerja saat ini.');
  }

  try {
    const realParent = await realpath(dirname(target));
    const parentRelative = relative(cwd, realParent);
    if (parentRelative === '..' || parentRelative.startsWith(`..${sep}`) || isAbsolute(parentRelative)) {
      throw new ScaffoldError('Direktori induk proyek mengarah ke luar direktori kerja.');
    }
  } catch (error) {
    if (error instanceof ScaffoldError) throw error;
    throw new ScaffoldError(
      `Direktori induk proyek harus sudah tersedia: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  try {
    await access(target);
    throw new ScaffoldError(`Direktori "${target}" sudah ada.`);
  } catch (error) {
    if (error instanceof ScaffoldError) throw error;
    if (error && typeof error === 'object' && 'code' in error && error.code !== 'ENOENT') throw error;
  }

  return target;
}

async function findTemplate(
  packageRoot,
  starterName,
  templatePackage,
  ownTemplate = true,
  ownTemplateFallback = false,
) {
  const candidates = [];
  if (ownTemplate) candidates.push(join(packageRoot, 'template'));

  // Preset package tanpa template sendiri dapat memakai template milik paket
  // create-* lain (mis. create-quoravel) yang merupakan dependency-nya.
  // Resolusi dimulai dari direktori paket pemanggil agar node_modules-nya dipakai.
  if (templatePackage) {
    try {
      const requireFromCaller = createRequire(join(packageRoot, 'package.json'));
      const manifestPath = requireFromCaller.resolve(`${templatePackage}/package.json`);
      candidates.push(join(dirname(manifestPath), 'template'));
    } catch {
      // Paket template tidak tersedia; lanjut ke kandidat berikutnya.
    }
  }

  if (starterName) candidates.push(join(packageRoot, '..', '..', 'starters', starterName));

  // Flag stack yang redundan (mis. --frontend pada create-quoravel-frontend)
  // tetap boleh memakai template paket itu sendiri sebagai upaya terakhir.
  if (ownTemplateFallback) candidates.push(join(packageRoot, 'template'));

  for (const candidate of candidates) {
    try {
      await access(join(candidate, 'package.json'));
      return candidate;
    } catch {
      // Coba kandidat berikutnya.
    }
  }

  return null;
}

async function ensureNodeTypesDependency(target, manifest) {
  let tsconfig;
  try {
    tsconfig = await readFile(join(target, 'tsconfig.json'), 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return;
    throw error;
  }

  // TypeScript projects that explicitly request Node ambient types must carry
  // @types/node themselves; the monorepo root dependency is not installed in
  // projects generated from a published starter package.
  if (!/"types"\\s*:\\s*\\[[^\\]]*"node"/s.test(tsconfig)) return;
  manifest.devDependencies ??= {};
  manifest.devDependencies['@types/node'] ??= '^22.10.2';
}

async function rewriteManifest(target, packageRoot) {
  const manifestPath = join(target, 'package.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const ownManifest = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  const releaseVersion = ownManifest.version;

  if (typeof releaseVersion !== 'string' || !/^0\.\d+\.\d+-beta\.\d+$/.test(releaseVersion)) {
    throw new ScaffoldError(`Versi paket tidak valid untuk scaffold beta: ${String(releaseVersion)}`);
  }

  manifest.name = basename(target).toLowerCase().replace(/[^a-z0-9-_]/g, '-');

  await ensureNodeTypesDependency(target, manifest);

  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const [dependency, version] of Object.entries(manifest[section] ?? {})) {
      if (typeof version === 'string' && version.startsWith('workspace:')) {
        manifest[section][dependency] = releaseVersion;
      }
    }
  }

  const unresolved = ['dependencies', 'devDependencies', 'optionalDependencies']
    .flatMap((section) => Object.entries(manifest[section] ?? {}))
    .filter(([, version]) => typeof version === 'string' && version.startsWith('workspace:'));
  if (unresolved.length > 0) {
    throw new ScaffoldError(
      `Templat masih memiliki workspace protocol: ${unresolved.map(([name]) => name).join(', ')}`,
    );
  }

  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return { manifest, releaseVersion };
}

/**
 * Records preset metadata in the generated app and appends it to the README
 * so every create-quoravel-* preset stays traceable.
 */
async function writePreset(target, preset, releaseVersion) {
  if (!preset) return;

  await writeFile(
    join(target, 'quoravel.preset.json'),
    `${JSON.stringify({ version: releaseVersion, ...preset }, null, 2)}\n`,
    'utf8',
  );

  try {
    const readmePath = join(target, 'README.md');
    const readme = await readFile(readmePath, 'utf8');
    const lines = ['', '## Preset', ''];

    if (typeof preset.title === 'string') lines.push(`**${preset.title}**`, '');
    if (typeof preset.description === 'string') lines.push(preset.description, '');
    if (preset.implementationStatus === 'preset-metadata-only') {
      lines.push('**Status implementasi:** blueprint metadata saja. Proyek ini memakai starter generik; fitur domain di bawah belum dibuat otomatis.', '');
    } else if (preset.implementationStatus === 'stack-template-only') {
      lines.push('**Status implementasi:** template frontend/backend generik dipilih melalui flag stack; fitur khusus preset tidak disertakan.', '');
    } else {
      lines.push('**Status implementasi:** menggunakan starter domain Quoravel yang tersedia. Integrasi produksi tetap perlu dikonfigurasi dan diuji.', '');
    }
    if (Array.isArray(preset.features) && preset.features.length > 0) {
      lines.push('**Target fitur:**', ...preset.features.map((feature) => `- ${String(feature)}`), '');
    }
    lines.push('Metadata preset tersimpan di `quoravel.preset.json`.', '');

    await writeFile(readmePath, `${readme.trimEnd()}\n${lines.join('\n')}`, 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code !== 'ENOENT') throw error;
  }
}

async function createEnvironmentFile(target) {
  try {
    const env = await readFile(join(target, '.env.example'), 'utf8');
    await writeFile(join(target, '.env'), env.replace(/^APP_KEY=.*$/gm, 'APP_KEY='), 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code !== 'ENOENT') throw error;
  }
}

async function installDependencies(target) {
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

/**
 * Copies a starter into a new project directory, rewrites the manifest and
 * optionally installs dependencies.
 *
 * @param {object} options
 * @param {string} options.packageRoot Absolute path of the create-* package.
 * @param {string} [options.starterName] Starter directory name fallback.
 * @param {string} [options.templatePackage] create-* package owning the template.
 * @param {Record<string, unknown>} [options.preset] Preset metadata written to the app.
 * @param {string[]} [options.args] CLI arguments (defaults to process.argv).
 * @param {string} [options.usage] Usage line shown without a target name.
 * @param {boolean} [options.migrate] Print the migrate step. Default `true`.
 * @returns {Promise<string>} The created project directory.
 */
export async function scaffold({
  packageRoot,
  starterName,
  templatePackage,
  preset,
  overlay,
  args = process.argv.slice(2),
  usage,
  migrate = true,
}) {
  const { targetName, shouldInstall, stack } = parseArgs(args);

  if (!targetName) {
    throw new ScaffoldError(`Penggunaan: ${usage ?? `npx create-quoravel@beta <nama-app> [--install]`}`);
  }

  // `--frontend`/`--backend` memilih stack: template khusus bila tersedia,
  // atau starter frontend-app/backend-app di dalam monorepo.
  const effectiveStarter =
    stack === 'frontend' ? 'frontend-app' : stack === 'backend' ? 'backend-app' : starterName;
  const effectiveTemplatePackage =
    stack === 'full' ? templatePackage : `create-quoravel-${stack}`;

  const target = await resolveTarget(targetName);
  const template = await findTemplate(
    packageRoot,
    effectiveStarter,
    effectiveTemplatePackage,
    stack === 'full',
    stack !== 'full' && basename(packageRoot) === `create-quoravel-${stack}`,
  );
  if (!template) {
    throw new ScaffoldError(
      `Templat starter "${effectiveStarter ?? effectiveTemplatePackage ?? 'unknown'}" tidak ditemukan. ` +
        (stack === 'full'
          ? ''
          : `Untuk stack ${stack}, gunakan paket create-quoravel-${stack} secara langsung.`),
    );
  }

  await mkdir(target, { recursive: true });
  await cp(template, target, {
    recursive: true,
    filter: (source) => !IGNORED.has(basename(source)),
  });

  // Overlay opsional: berkas tambahan milik paket create-* di atas template.
  if (overlay) {
    const overlayDirectory = join(packageRoot, overlay);
    try {
      await access(overlayDirectory);
      await cp(overlayDirectory, target, {
        recursive: true,
        filter: (source) => !IGNORED.has(basename(source)),
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code !== 'ENOENT') throw error;
    }
  }

  const { manifest, releaseVersion } = await rewriteManifest(target, packageRoot);
  const implementationStatus = stack !== 'full'
    ? 'stack-template-only'
    : effectiveStarter === 'default-app'
      ? 'preset-metadata-only'
      : 'starter-backed';
  await writePreset(
    target,
    preset ? { ...preset, stack, implementationStatus } : undefined,
    releaseVersion,
  );
  await createEnvironmentFile(target);

  console.log(`\n✔ Proyek "${manifest.name}" dibuat di ${target}\n`);
  console.log('Langkah berikutnya:');
  console.log(`  cd ${targetName}`);
  console.log('  npm install');
  if (migrate && stack !== 'frontend') console.log('  npx quora migrate');
  console.log('  npx quora dev\n');

  if (shouldInstall) await installDependencies(target);

  return target;
}
