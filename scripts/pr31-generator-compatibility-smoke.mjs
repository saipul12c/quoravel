import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const temp = await mkdtemp(join(tmpdir(), 'quoravel-release-smoke-'));
const tarballDir = join(temp, 'tarballs');
const toolsDir = join(temp, 'scaffolder-tools');
const appDir = join(temp, 'consumer-app');
// Install every publishable runtime package locally, not only the
// small scaffold subset. Generated applications may depend on any of the
// 135 public @quoravel/* packages (for example, @quoravel/ai-core).
const runtimePackages = [];
for (const entry of await readdir(join(root, 'packages'), { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const directory = join(root, 'packages', entry.name);
  let manifest;
  try {
    manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') continue;
    throw error;
  }
  if (manifest.name?.startsWith('@quoravel/') && manifest.private !== true) {
    runtimePackages.push({ directory: join('packages', entry.name), name: manifest.name });
  }
}
runtimePackages.sort((a, b) => a.name.localeCompare(b.name));
if (runtimePackages.length !== 135) {
  throw new Error(`Inventaris runtime berubah: ditemukan ${runtimePackages.length} paket @quoravel/*; baseline smoke yang diharapkan 135.`);
}
// The umbrella scaffolder is published as `create-quoravel` (unscoped),
// so it is not part of the @quoravel/* runtime inventory above. Every
// create-quoravel-* generator imports its public ./scaffold subpath at runtime;
// include this foundation artifact explicitly in the isolated consumer install.
const packageDirectories = [
  'packages/create-quoravel',
  // This separate published installer is intentionally excluded from the
  // create-quoravel-* generator loop below, but its executable is smoke-tested
  // later and therefore must be installed from its own packed artifact.
  'packages/create-quoravel-cli',
  ...runtimePackages.map(({ directory }) => directory),
];
const generatorDirectories = (await readdir(join(root, 'packages'), { withFileTypes: true }))
  .filter((entry) => entry.isDirectory() && entry.name.startsWith('create-quoravel-') && entry.name !== 'create-quoravel-cli')
  .map((entry) => join('packages', entry.name))
  .sort();

async function run(command, args, cwd, env = process.env) {
  await new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: 'inherit', shell: process.platform === 'win32' });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`${command} ${args.join(' ')} gagal (code=${code}, signal=${signal}).`));
    });
  });
}

async function pack(directory) {
  const before = new Set((await readdir(tarballDir)).filter((file) => file.endsWith('.tgz')));
  await run('pnpm', ['pack', '--pack-destination', tarballDir], join(root, directory));
  const created = (await readdir(tarballDir)).filter((file) => file.endsWith('.tgz') && !before.has(file));
  if (created.length !== 1) {
    throw new Error(`Paket ${directory} menghasilkan ${created.length} tarball, seharusnya tepat satu.`);
  }
  return join(tarballDir, created[0]);
}

let devServer;
try {
  await mkdir(tarballDir, { recursive: true });
  await mkdir(toolsDir, { recursive: true });
  const tarballs = new Map();
  const packageManifests = new Map();

  // Pack real publishable artifacts in dependency order. create-quoravel's
  // prepack hook synchronizes the starter into the package archive.
  for (const directory of [...packageDirectories, ...generatorDirectories]) {
    const tarball = await pack(directory);
    const packageJson = JSON.parse(await readFile(join(root, directory, 'package.json'), 'utf8'));
    tarballs.set(packageJson.name, tarball);
    packageManifests.set(packageJson.name, packageJson);
  }

  // Keep npm's Windows command line short: install local tarballs from a
  // generated manifest instead of passing 119+ absolute paths as CLI args.
  const localDependencies = Object.fromEntries(
    [...tarballs].map(([name, tarball]) => [name, `file:../tarballs/${tarball.split(/[\\\\/]/).at(-1)}`]),
  );
  await writeFile(join(toolsDir, 'package.json'), JSON.stringify({
    private: true,
    type: 'module',
    dependencies: localDependencies,
  }, null, 2));
  await run('npm', ['install', '--no-audit', '--no-fund', '--no-package-lock'], toolsDir);

  // Verify every public JavaScript entrypoint from every publishable runtime
  // package using a real CommonJS consumer. Node 22 provides native require(esm)
  // support; this intentionally catches top-level-await graphs and broken exports.
  function hasRuntimeTarget(value) {
    if (typeof value === 'string') return /\.(?:[cm]?js)(?:[?#].*)?$/.test(value);
    if (Array.isArray(value)) return value.some(hasRuntimeTarget);
    if (value && typeof value === 'object') {
      return Object.entries(value)
        .filter(([condition]) => !condition.startsWith('types'))
        .some(([, target]) => hasRuntimeTarget(target));
    }
    return false;
  }

  function publicEntryPoints(manifest) {
    if (manifest.private === true || !manifest.name?.startsWith('@quoravel/')) return [];
    const exportsField = manifest.exports;
    let exportPaths = [];
    if (typeof exportsField === 'string' || Array.isArray(exportsField)) {
      if (hasRuntimeTarget(exportsField)) exportPaths = ['.'];
    } else if (exportsField && typeof exportsField === 'object') {
      const keys = Object.keys(exportsField);
      exportPaths = keys.some((key) => key.startsWith('.'))
        ? keys.filter((key) => key !== './package.json' && hasRuntimeTarget(exportsField[key]))
        : hasRuntimeTarget(exportsField) ? ['.'] : [];
    } else if (hasRuntimeTarget(manifest.main ?? manifest.module)) {
      exportPaths = ['.'];
    }
    return exportPaths.map((subpath) => subpath === '.'
      ? manifest.name
      : manifest.name + subpath.slice(1));
  }

  function supportsSynchronousRequire(value) {
    if (Array.isArray(value)) return value.some(supportsSynchronousRequire);
    if (!value || typeof value !== 'object') return false;
    return Object.entries(value).some(([condition, target]) =>
      condition === 'require' || condition === 'module-sync'
      || (!condition.startsWith('types') && supportsSynchronousRequire(target)));
  }

  function publicRequireEntryPoints(manifest) {
    const exportsField = manifest.exports;
    if (typeof exportsField === 'string' || Array.isArray(exportsField)) return [];
    if (!exportsField || typeof exportsField !== 'object') return [];
    const keys = Object.keys(exportsField);
    const paths = keys.some((key) => key.startsWith('.'))
      ? keys.filter((key) => key !== './package.json' && supportsSynchronousRequire(exportsField[key]))
      : supportsSynchronousRequire(exportsField) ? ['.'] : [];
    return paths.map((subpath) => subpath === '.'
      ? manifest.name
      : manifest.name + subpath.slice(1));
  }

  const runtimeManifests = [...packageManifests.values()]
    .filter((manifest) => !manifest.name.startsWith('create-quoravel'));
  const consumerSpecifiers = runtimeManifests.flatMap(publicEntryPoints).sort();
  const requireSpecifiers = runtimeManifests.flatMap(publicRequireEntryPoints).sort();
  if (consumerSpecifiers.length === 0) {
    throw new Error('Tidak ditemukan entrypoint publik runtime untuk pengujian ESM import.');
  }
  const consumerProbe = join(toolsDir, 'consumer-smoke.cjs');
  await writeFile(consumerProbe, [
    `const importSpecifiers = ${JSON.stringify(consumerSpecifiers)};`,
    `const requireSpecifiers = ${JSON.stringify(requireSpecifiers)};`,
    'const failures = [];',
    '(async () => {',
    '  for (const specifier of importSpecifiers) {',
    '    try {',
    '      const namespace = await import(specifier);',
    '      if (!namespace || typeof namespace !== "object") throw new Error("import() returned an invalid namespace");',
    '    } catch (error) {',
    '      failures.push({ specifier, operation: "import()", message: error instanceof Error ? error.message : String(error) });',
    '    }',
    '  }',
    '  for (const specifier of requireSpecifiers) {',
    '    try {',
    '      const required = require(specifier);',
    '      if (!required || (typeof required !== "object" && typeof required !== "function")) {',
    '        throw new Error("require() returned an invalid value");',
    '      }',
    '    } catch (error) {',
    '      failures.push({ specifier, operation: "require()", message: error instanceof Error ? error.message : String(error) });',
    '    }',
    '  }',
    '  if (failures.length) {',
    '    for (const failure of failures) console.error(`✘ ${failure.operation} ${failure.specifier}: ${failure.message}`);',
    '    process.exitCode = 1;',
    '  } else {',
    '    console.log(`✔ ESM import() passed for ${importSpecifiers.length} public entrypoints; CommonJS require() passed for ${requireSpecifiers.length} explicitly synchronous entrypoints.`);',
    '  }',
    '})().catch((error) => { console.error(error); process.exitCode = 1; });',
    '',
  ].join('\n'));
  await run(process.execPath, [consumerProbe], toolsDir);

  const creator = join(toolsDir, 'node_modules', '.bin', 'create-quoravel');
  await run(creator, ['consumer-app'], temp);

  // The CLI is a separate published entry point and must carry its own
  // synchronized template in the packed archive as well.
  const cliCreator = join(toolsDir, 'node_modules', '.bin', 'quora');
  await run(cliCreator, ['new', 'cli-consumer-app'], temp);
  const cliAppDir = join(temp, 'cli-consumer-app');
  const expectedVersion = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version;
  const cliAppPackage = JSON.parse(await readFile(join(cliAppDir, 'package.json'), 'utf8'));
  const cliWorkspaceDependencies = ['dependencies', 'devDependencies', 'optionalDependencies']
    .flatMap((section) => Object.entries(cliAppPackage[section] ?? {}))
    .filter(([, version]) => typeof version === 'string' && version.startsWith('workspace:'));
  if (cliWorkspaceDependencies.length > 0) {
    throw new Error(
      `Scaffold hasil quora new masih mengandung workspace protocol: ${cliWorkspaceDependencies.map(([name]) => name).join(', ')}`,
    );
  }
  const cliInternalDependencies = ['dependencies', 'devDependencies']
    .flatMap((section) => Object.entries(cliAppPackage[section] ?? {}))
    .filter(([name]) => name.startsWith('@quoravel/'));
  if (cliInternalDependencies.some(([, version]) => version !== expectedVersion)) {
    throw new Error(`Versi dependensi internal hasil quora new tidak sinkron; seharusnya ${expectedVersion}.`);
  }

  // Exercise every published create-quoravel-* executable, not only the
  // umbrella creator. This catches missing packed templates, broken bin names,
  // unresolved workspace ranges, and preset metadata regressions.
  let generatorCount = 0;
  for (const directory of generatorDirectories) {
    const manifest = JSON.parse(await readFile(join(root, directory, 'package.json'), 'utf8'));
    const binEntries = typeof manifest.bin === 'string'
      ? [[manifest.name, manifest.bin]]
      : Object.entries(manifest.bin ?? {});
    if (binEntries.length !== 1) {
      throw new Error(`Generator ${manifest.name} harus memiliki tepat satu executable bin.`);
    }

    const [binName] = binEntries[0];
    const executable = join(toolsDir, 'node_modules', '.bin', binName);
    const projectName = `preset-smoke-${manifest.name.replace(/^create-quoravel-/, '')}`;
    await run(executable, [projectName], temp);

    const generatedDirectory = join(temp, projectName);
    const generatedManifest = JSON.parse(await readFile(join(generatedDirectory, 'package.json'), 'utf8'));
    const unresolved = ['dependencies', 'devDependencies', 'optionalDependencies']
      .flatMap((section) => Object.entries(generatedManifest[section] ?? {}))
      .filter(([, version]) => typeof version === 'string' && version.startsWith('workspace:'));
    if (unresolved.length > 0) {
      throw new Error(`Generator ${manifest.name} menghasilkan workspace protocol: ${unresolved.map(([name]) => name).join(', ')}`);
    }
    const internal = ['dependencies', 'devDependencies']
      .flatMap((section) => Object.entries(generatedManifest[section] ?? {}))
      .filter(([name]) => name.startsWith('@quoravel/'));
    if (internal.some(([, version]) => version !== expectedVersion)) {
      throw new Error(`Generator ${manifest.name} menghasilkan versi dependensi internal yang tidak sinkron.`);
    }

    const binSource = await readFile(join(root, directory, 'bin', 'index.js'), 'utf8');
    if (binSource.includes('preset:')) {
      const presetPath = join(generatedDirectory, 'quoravel.preset.json');
      const preset = JSON.parse(await readFile(presetPath, 'utf8'));
      if (!['preset-metadata-only', 'starter-backed', 'stack-template-only'].includes(preset.implementationStatus)) {
        throw new Error(`Generator ${manifest.name} tidak menandai status implementasi preset.`);
      }
      const readme = await readFile(join(generatedDirectory, 'README.md'), 'utf8');
      if (!readme.includes('Status implementasi')) {
        throw new Error(`README hasil generator ${manifest.name} tidak menjelaskan status implementasi.`);
      }
    }

    generatorCount++;
  }
  if (generatorCount !== generatorDirectories.length || generatorCount !== 109) {
    throw new Error(`Hanya ${generatorCount}/${generatorDirectories.length} generator yang diuji; target inventaris 109.`);
  }

  // create-quoravel-cli is an installer for an existing project, not a
  // project generator. Verify its distinct packed artifact and behavior separately.
  if (!tarballs.has('create-quoravel-cli')) {
    throw new Error('Artefak create-quoravel-cli tidak ikut dipack dan dipasang dari tarball lokal.');
  }
  const cliInstallTarget = 'cli-installer-smoke';
  const cliInstaller = join(toolsDir, 'node_modules', '.bin', 'create-quoravel-cli');
  await run(cliInstaller, [cliInstallTarget], temp);
  const installedCliManifest = JSON.parse(await readFile(join(temp, cliInstallTarget, 'package.json'), 'utf8'));
  if (installedCliManifest.devDependencies?.['@quoravel/cli'] !== expectedVersion) {
    throw new Error('create-quoravel-cli tidak menambahkan versi @quoravel/cli yang sesuai.');
  }
  for (const script of ['dev', 'build', 'migrate']) {
    if (typeof installedCliManifest.scripts?.[script] !== 'string') {
      throw new Error(`create-quoravel-cli tidak menambahkan script ${script}.`);
    }
  }

  const appPackagePath = join(appDir, 'package.json');
  const appPackage = JSON.parse(await readFile(appPackagePath, 'utf8'));
  const unresolvedWorkspaceDependencies = ['dependencies', 'devDependencies', 'optionalDependencies']
    .flatMap((section) => Object.entries(appPackage[section] ?? {}))
    .filter(([, version]) => typeof version === 'string' && version.startsWith('workspace:'));
  if (unresolvedWorkspaceDependencies.length > 0) {
    throw new Error(
      `Scaffold hasil create-quoravel masih mengandung workspace protocol: ${unresolvedWorkspaceDependencies.map(([name]) => name).join(', ')}`,
    );
  }

  const internalDependencies = ['dependencies', 'devDependencies']
    .flatMap((section) => Object.entries(appPackage[section] ?? {}))
    .filter(([name]) => name.startsWith('@quoravel/'));
  if (internalDependencies.some(([, version]) => version !== expectedVersion)) {
    throw new Error(
      `Versi dependensi internal scaffold tidak sinkron; seharusnya seluruhnya ${expectedVersion}.`,
    );
  }

  for (const section of ['dependencies', 'devDependencies']) {
    for (const dependency of Object.keys(appPackage[section] ?? {})) {
      if (tarballs.has(dependency)) {
        appPackage[section][dependency] = `file:${tarballs.get(dependency)}`;
      }
    }
  }
  await writeFile(appPackagePath, `${JSON.stringify(appPackage, null, 2)}\n`);

  await run('npm', ['install', '--no-audit', '--no-fund', '--no-package-lock'], appDir);
  const cli = join(appDir, 'node_modules', '@quoravel', 'cli', 'dist', 'bin.js');
  const env = {
    ...process.env,
    APP_ENV: 'test',
    DB_CONNECTION: 'sqlite',
    DB_DATABASE: join(appDir, 'database', 'database.sqlite'),
    PORT: '3187',
  };

  await run(process.execPath, [cli, 'build'], appDir, env);
  await run(process.execPath, [cli, 'migrate'], appDir, env);

  const database = await readFile(join(appDir, 'database', 'database.sqlite'));
  if (database.length < 100) throw new Error('Database SQLite hasil migrasi kosong atau tidak valid.');

  devServer = spawn(process.execPath, [cli, 'dev', '--port', '3187'], {
    cwd: appDir,
    env,
    stdio: 'inherit',
  });

  let healthy = false;
  let lastError;
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (devServer.exitCode !== null) {
      throw new Error(`Dev server berhenti lebih awal (exit ${devServer.exitCode}).`);
    }
    try {
      const response = await fetch('http://127.0.0.1:3187/_quoravel/health');
      if (response.ok) {
        // The dashboard is intentionally protected now. Exercise the real
        // CSRF-protected login flow before asserting the authenticated SSR page.
        const loginPage = await fetch('http://127.0.0.1:3187/login');
        const loginHtml = await loginPage.text();
        const csrfToken = loginHtml.match(/name="_token" value="([^"]+)"/)?.[1];
        const initialCookie = loginPage.headers.get('set-cookie')?.split(';', 1)[0];
        if (!loginPage.ok || !csrfToken || !initialCookie) {
          throw new Error('Halaman login/CSRF hasil scaffold tidak merespons sesuai harapan.');
        }

        const login = await fetch('http://127.0.0.1:3187/login', {
          method: 'POST',
          redirect: 'manual',
          headers: {
            cookie: initialCookie,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            _token: csrfToken,
            email: 'demo@quoravel.dev',
            password: 'password',
          }),
        });
        const authenticatedCookie = login.headers.get('set-cookie')?.split(';', 1)[0];
        if (login.status !== 302 || !authenticatedCookie) {
          throw new Error(`Login hasil scaffold gagal (HTTP ${login.status}).`);
        }

        const home = await fetch('http://127.0.0.1:3187/', {
          headers: { cookie: authenticatedCookie },
        });
        const html = await home.text();
        if (!home.ok || !html.includes('Ekosistem Quoravel')) {
          throw new Error('Halaman beranda terautentikasi hasil scaffold tidak merespons sesuai harapan.');
        }
        healthy = true;
        break;
      }
      lastError = new Error(`Health endpoint mengembalikan HTTP ${response.status}.`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 500));
  }
  if (!healthy) throw new Error(`Aplikasi hasil scaffold tidak siap dalam 60 detik: ${lastError?.message ?? 'timeout'}`);

  await run(process.execPath, [join(root, 'scripts', 'registry-smoke.mjs')], appDir, { ...env, PORT: '3188' });

  console.log(`\n✔ Release smoke test berhasil: ${generatorCount} preset generator + create-quoravel umbrella + create-quoravel-cli installer, npm install, build, migrate, HTTP health + SSR.`);
} finally {
  if (devServer && devServer.exitCode === null) {
    devServer.kill('SIGTERM');
    await Promise.race([
      new Promise((resolvePromise) => devServer.once('exit', resolvePromise)),
      new Promise((resolvePromise) => setTimeout(resolvePromise, 10_000)),
    ]);
    if (devServer.exitCode === null) devServer.kill('SIGKILL');
  }
  await rm(temp, { recursive: true, force: true });
}
