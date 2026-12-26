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

async function run(command, args, cwd, env = process.env) {
  await new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: 'inherit', shell: process.platform === 'win32' });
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


async function verifyGeneratedRuntime(entry, projectDir, env, port) {
  const server = spawn(process.execPath, [join(projectDir, 'dist', 'server', 'server.js')], {
    cwd: projectDir,
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  let spawnError;
  server.stderr?.on('data', (chunk) => { stderr += chunk.toString(); });
  server.once('error', (error) => { spawnError = error; });

  const baseUrl = 'http://127.0.0.1:' + port;
  const healthPath = entry.starter === 'backend-app' ? '/api/health' : '/_quoravel/health';
  let routeCount = 0;

  try {
    let healthy = false;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (spawnError) throw spawnError;
      if (server.exitCode !== null || server.signalCode !== null) {
        throw new Error(entry.starter + ' server berhenti sebelum siap: ' + stderr);
      }
      try {
        const response = await fetch(baseUrl + healthPath);
        if (response.ok) {
          healthy = true;
          break;
        }
      } catch {
        // Server belum siap menerima koneksi.
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (!healthy) throw new Error(entry.starter + ' health endpoint tidak siap: ' + stderr);

    const routesByStarter = {
      'admin-app': ['/login', '/', '/admin/users'],
      'auth-app': ['/', '/login', '/register', '/account'],
      'blog-app': ['/', '/posts/selamat-datang-di-quoravel-blog', '/login', '/admin', '/admin/posts/new', '/admin/posts/1/edit'],
      'ecommerce-app': ['/', '/products/1', '/cart', '/orders', '/admin/orders', '/login'],
      'frontend-app': ['/'],
      'saas-app': ['/', '/login', '/dashboard', '/teams/1', '/billing'],
      'telwincss-app': ['/'],
    };

    for (const route of routesByStarter[entry.starter] ?? []) {
      const response = await fetch(baseUrl + route, { redirect: 'manual' });
      if (![200, 301, 302, 303, 307, 308, 401, 403].includes(response.status)) {
        throw new Error(entry.starter + ' route ' + route + ' mengembalikan HTTP ' + response.status + '.');
      }
      routeCount += 1;
    }

    if (entry.starter === 'api-app' || entry.starter === 'backend-app') {
      const response = await fetch(baseUrl + '/api/posts', { redirect: 'manual' });
      if (response.status !== 200) {
        throw new Error(entry.starter + ' GET /api/posts mengembalikan HTTP ' + response.status + '.');
      }
      routeCount += 1;
    }

    await verifyGeneratedDomainWorkflows(entry, baseUrl);
    console.log('✔ ' + entry.starter + ': runtime health dan ' + routeCount + ' route lulus.');
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      server.kill('SIGTERM');
      await Promise.race([
        new Promise((resolve) => server.once('exit', resolve)),
        new Promise((resolve) => setTimeout(resolve, 5_000)),
      ]);
      if (server.exitCode === null && server.signalCode === null) server.kill('SIGKILL');
    }
  }
}

async function verifyGeneratedDomainWorkflows(entry, baseUrl) {
  async function expectStatus(response, expected, label) {
    if (response.status !== expected) {
      throw new Error(entry.starter + ' ' + label + ' mengembalikan HTTP ' + response.status
        + ', seharusnya ' + expected + '.');
    }
  }

  if (entry.starter === 'api-app') {
    const unauthorized = await fetch(baseUrl + '/api/posts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Unauthorized smoke', body: 'must be rejected' }),
    });
    await expectStatus(unauthorized, 401, 'POST tanpa bearer token');

    const headers = { authorization: 'Bearer demo-token', 'content-type': 'application/json' };
    const createdResponse = await fetch(baseUrl + '/api/posts', {
      method: 'POST', headers,
      body: JSON.stringify({ title: 'Generated API smoke', body: 'created', published: true }),
    });
    await expectStatus(createdResponse, 201, 'POST authenticated');
    const created = await createdResponse.json();
    const id = created.data?.id;
    if (!Number.isSafeInteger(id)) throw new Error('api-app tidak mengembalikan ID post hasil create.');

    const readResponse = await fetch(baseUrl + '/api/posts/' + id);
    await expectStatus(readResponse, 200, 'GET created post');
    const read = await readResponse.json();
    if (read.data?.title !== 'Generated API smoke') throw new Error('api-app tidak menyimpan post hasil create.');

    const updateResponse = await fetch(baseUrl + '/api/posts/' + id, {
      method: 'PUT', headers,
      body: JSON.stringify({ title: 'Generated API smoke updated', body: 'updated', published: false }),
    });
    await expectStatus(updateResponse, 200, 'PUT authenticated');
    const updated = await updateResponse.json();
    if (updated.data?.title !== 'Generated API smoke updated' || updated.data?.published !== 0) {
      throw new Error('api-app tidak menyimpan perubahan post.');
    }

    const deleteResponse = await fetch(baseUrl + '/api/posts/' + id, { method: 'DELETE', headers });
    await expectStatus(deleteResponse, 204, 'DELETE authenticated');
    await expectStatus(await fetch(baseUrl + '/api/posts/' + id), 404, 'GET deleted post');
    console.log('✔ api-app: bearer authorization, create/read/update/delete dan persistence lulus.');
  }

  if (entry.starter === 'backend-app') {
    const unauthorized = await fetch(baseUrl + '/api/posts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Unauthorized smoke', body: 'must be rejected' }),
    });
    await expectStatus(unauthorized, 401, 'POST tanpa API_WRITE_TOKEN');

    const headers = {
      authorization: 'Bearer generated-smoke-write-token',
      'content-type': 'application/json',
    };
    const createdResponse = await fetch(baseUrl + '/api/posts', {
      method: 'POST', headers,
      body: JSON.stringify({ title: 'Generated backend smoke', body: 'created' }),
    });
    await expectStatus(createdResponse, 201, 'POST authenticated');
    const created = await createdResponse.json();
    const id = created.data?.id;
    if (!Number.isSafeInteger(id)) throw new Error('backend-app tidak mengembalikan ID post hasil create.');

    const readResponse = await fetch(baseUrl + '/api/posts/' + id);
    await expectStatus(readResponse, 200, 'GET created post');
    const read = await readResponse.json();
    if (read.data?.title !== 'Generated backend smoke') throw new Error('backend-app tidak menyimpan post hasil create.');

    const deleteResponse = await fetch(baseUrl + '/api/posts/' + id, { method: 'DELETE', headers });
    await expectStatus(deleteResponse, 204, 'DELETE authenticated');
    await expectStatus(await fetch(baseUrl + '/api/posts/' + id), 404, 'GET deleted post');
    console.log('✔ backend-app: bearer authorization, create/read/delete dan persistence lulus.');
  }
}

async function verifyGeneratedProject(entry, closure, tarballs, index) {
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

  const port = 3410 + index;
  const runtimeEnv = {
    ...process.env,
    APP_ENV: 'test',
    DB_CONNECTION: 'sqlite',
    DB_DATABASE: join(projectDir, 'database', 'generated-smoke.sqlite'),
    PORT: String(port),
    API_WRITE_TOKEN: 'generated-smoke-write-token',
  };
  if (typeof manifest.scripts?.migrate === 'string') {
    await run('npm', ['run', 'migrate'], projectDir, runtimeEnv);
  }
  await verifyGeneratedRuntime(entry, projectDir, runtimeEnv, port);

  console.log('✔ ' + entry.generator + ' → ' + entry.starter + ': install, typecheck, build'
    + (manifest.scripts?.migrate ? ', migrate' : '') + ', runtime route smoke lulus.');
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

  for (const [index, entry] of starters.entries()) {
    await verifyGeneratedProject(entry, closures.get(entry.starter), tarballs, index);
  }

  console.log('\n✔ Install, typecheck, production build, migrasi, dan runtime route smoke lulus untuk '
    + starters.length + ' generated dedicated starter projects.');
} finally {
  await rm(temp, { recursive: true, force: true });
}
