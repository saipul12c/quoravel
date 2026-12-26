import { access, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const temp = await mkdtemp(join(tmpdir(), 'quoravel-generated-starter-smoke-'));
const tarballDir = join(temp, 'tarballs');
const toolsDir = join(temp, 'generator-tools');
const starters = [
  { generator: 'create-quoravel-admin', starter: 'admin-app' },
  { generator: 'create-quoravel-api', starter: 'api-app' },
  { generator: 'create-quoravel-auth', starter: 'auth-app' },
  { generator: 'create-quoravel-backend', starter: 'backend-app' },
  { generator: 'create-quoravel-blog', starter: 'blog-app' },
  { generator: 'create-quoravel-ecommerce', starter: 'ecommerce-app' },
  { generator: 'create-quoravel-frontend', starter: 'frontend-app' },
  { generator: 'create-quoravel-saas', starter: 'saas-app' },
  { generator: 'create-quoravel-telwincss', starter: 'telwincss-app' },
];

async function run(command, args, cwd) {
  await new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolvePromise();
      else reject(new Error(command + ' ' + args.join(' ') + ' gagal (code=' + code + ', signal=' + signal + ').'));
    });
  });
}

async function readManifest(directory) {
  return JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
}

async function pack(directory) {
  const before = new Set((await readdir(tarballDir)).filter((file) => file.endsWith('.tgz')));
  await run('pnpm', ['pack', '--pack-destination', tarballDir], join(root, directory));
  const created = (await readdir(tarballDir)).filter((file) => file.endsWith('.tgz') && !before.has(file));
  if (created.length !== 1) throw new Error('Paket ' + directory + ' menghasilkan ' + created.length + ' tarball.');
  const manifest = await readManifest(join(root, directory));
  return { name: manifest.name, path: join(tarballDir, created[0]) };
}

async function collectInternalPackages(starter) {
  const packageDirectoryByName = new Map();
  const entries = await readdir(join(root, 'packages'), { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const manifest = await readManifest(join(root, 'packages', entry.name));
      if (typeof manifest.name === 'string' && manifest.name.startsWith('@quoravel/')) {
        packageDirectoryByName.set(manifest.name, join('packages', entry.name));
      }
    } catch {
      // Ignore non-package directories.
    }
  }

  const starterManifest = await readManifest(join(root, 'starters', starter));
  const orderedDirectories = [];
  const names = new Set();
  const visiting = new Set();

  async function visit(name) {
    if (!name.startsWith('@quoravel/') || names.has(name)) return;
    if (visiting.has(name)) throw new Error('Siklus dependency internal ditemukan pada ' + name + '.');
    const directory = packageDirectoryByName.get(name);
    if (!directory) throw new Error('Paket internal ' + name + ' tidak ditemukan di packages/.');
    visiting.add(name);
    const manifest = await readManifest(join(root, directory));
    for (const section of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const dependency of Object.keys(manifest[section] ?? {})) {
        if (!dependency.startsWith('@quoravel/')) continue;
        if (section === 'peerDependencies' && manifest.peerDependenciesMeta?.[dependency]?.optional === true) continue;
        await visit(dependency);
      }
    }
    visiting.delete(name);
    names.add(name);
    orderedDirectories.push(directory);
  }

  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const dependency of Object.keys(starterManifest[section] ?? {})) {
      if (!dependency.startsWith('@quoravel/')) continue;
      if (section === 'peerDependencies' && starterManifest.peerDependenciesMeta?.[dependency]?.optional === true) continue;
      await visit(dependency);
    }
  }
  return { names: [...names], directories: orderedDirectories };
}

async function verifyGeneratedProject(entry, closure, tarballs) {
  const projectName = 'generated-' + entry.starter;
  await run(join(toolsDir, 'node_modules', '.bin', entry.generator), [projectName], temp);
  const projectDir = join(temp, projectName);
  const manifestPath = join(projectDir, 'package.json');
  const originalPackageJson = await readFile(manifestPath, 'utf8');
  const manifest = JSON.parse(originalPackageJson);

  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const [name, version] of Object.entries(manifest[section] ?? {})) {
      if (typeof version === 'string' && version.startsWith('workspace:')) {
        throw new Error(entry.generator + ' menghasilkan workspace protocol: ' + name + '.');
      }
    }
  }
  if (manifest.scripts?.dev !== 'quora dev' || manifest.scripts?.build !== 'quora build') {
    throw new Error(entry.starter + ' tidak memakai script CLI standalone quora dev/build.');
  }
  if (manifest.devDependencies?.['@types/node'] !== '^22.10.2') {
    throw new Error(entry.starter + ' belum mendeklarasikan @types/node untuk typecheck standalone.');
  }
  if (entry.starter === 'telwincss-app'
    && (manifest.peerDependencies?.tailwindcss !== '4.3.0'
      || manifest.peerDependenciesMeta?.tailwindcss?.optional !== true
      || manifest.dependencies?.tailwindcss !== undefined)) {
    throw new Error('telwincss-app harus mempertahankan Tailwind CSS sebagai optional peer dependency.');
  }

  const installManifest = JSON.parse(originalPackageJson);
  const directInternal = new Set();
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const name of Object.keys(installManifest[section] ?? {})) {
      if (!name.startsWith('@quoravel/')) continue;
      const tarball = tarballs.get(name);
      if (!tarball) throw new Error('Tarball lokal tidak tersedia untuk dependency ' + name + '.');
      installManifest[section][name] = 'file:' + tarball;
      directInternal.add(name);
    }
  }
  for (const name of closure.names) {
    if (directInternal.has(name)) continue;
    const tarball = tarballs.get(name);
    if (!tarball) throw new Error('Tarball lokal tidak tersedia untuk dependency transitif ' + name + '.');
    installManifest.devDependencies ??= {};
    installManifest.devDependencies[name] = 'file:' + tarball;
  }

  try {
    await writeFile(manifestPath, JSON.stringify(installManifest, null, 2) + '\n', 'utf8');
    await run('npm', ['install', '--no-audit', '--no-fund', '--no-package-lock'], projectDir);
  } finally {
    await writeFile(manifestPath, originalPackageJson, 'utf8');
  }

  const typeScriptCli = join(projectDir, 'node_modules', 'typescript', 'bin', 'tsc');
  await access(typeScriptCli);
  await run(process.execPath, [typeScriptCli, '--noEmit'], projectDir);
  await run('npm', ['run', 'build'], projectDir);
  if (typeof manifest.scripts?.migrate === 'string') await run('npm', ['run', 'migrate'], projectDir);

  console.log('✔ ' + entry.generator + ' → ' + entry.starter + ': install, typecheck, build'
    + (manifest.scripts?.migrate ? ', migrate' : '') + ' lulus.');
}

try {
  await mkdir(tarballDir, { recursive: true });
  await mkdir(toolsDir, { recursive: true });

  const closures = new Map();
  const packageDirectories = [];
  const seenDirectories = new Set();
  for (const entry of starters) {
    const closure = await collectInternalPackages(entry.starter);
    closures.set(entry.starter, closure);
    for (const directory of closure.directories) {
      if (seenDirectories.has(directory)) continue;
      seenDirectories.add(directory);
      packageDirectories.push(directory);
    }
  }

  const tarballs = new Map();
  const packTargets = [...packageDirectories, 'packages/create-quoravel',
    ...starters.map((entry) => 'packages/' + entry.generator)];
  for (const directory of packTargets) {
    const packed = await pack(directory);
    if (tarballs.has(packed.name)) throw new Error('Nama paket tarball duplikat: ' + packed.name + '.');
    tarballs.set(packed.name, packed.path);
  }

  await writeFile(join(toolsDir, 'package.json'), JSON.stringify({ private: true, type: 'module' }, null, 2));
  await run('npm', ['install', '--no-audit', '--no-fund', '--no-package-lock', ...tarballs.values()], toolsDir);

  for (const entry of starters) await verifyGeneratedProject(entry, closures.get(entry.starter), tarballs);

  console.log('\n✔ Install, typecheck, production build, dan migrasi (jika tersedia) lulus untuk '
    + starters.length + ' generated dedicated starter projects.');
} finally {
  await rm(temp, { recursive: true, force: true });
}
