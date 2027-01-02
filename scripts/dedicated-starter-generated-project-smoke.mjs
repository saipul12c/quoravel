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
  { generator: 'create-quoravel-lms', starter: 'lms-app' },
  { generator: 'create-quoravel-crm', starter: 'crm-app' },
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


async function runExpectFailure(command, args, cwd, env, expectedMessage) {
  await new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });
    let output = '';
    child.stdout?.on('data', (chunk) => { output += chunk.toString(); });
    child.stderr?.on('data', (chunk) => { output += chunk.toString(); });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) {
        reject(new Error(command + ' ' + args.join(' ') + ' seharusnya gagal, tetapi justru berhasil.'));
      } else if (!output.includes(expectedMessage)) {
        reject(new Error('Perintah gagal dengan pesan yang tidak diharapkan: ' + output));
      } else {
        resolvePromise();
      }
    });
  });
}

async function verifyAdminProductionBootstrap(projectDir) {
  const appKey = 'generated-smoke-production-app-key-32-characters';
  const missingCredentialsEnv = {
    ...process.env,
    APP_ENV: 'production',
    APP_KEY: appKey,
    DB_CONNECTION: 'sqlite',
    DB_DATABASE: join(projectDir, 'database', 'admin-production-missing.sqlite'),
  };
  delete missingCredentialsEnv.BOOTSTRAP_ADMIN_EMAIL;
  delete missingCredentialsEnv.BOOTSTRAP_ADMIN_PASSWORD;

  const requiredMessage = 'BOOTSTRAP_ADMIN_EMAIL dan BOOTSTRAP_ADMIN_PASSWORD';
  await runExpectFailure(
    'npm',
    ['run', 'migrate'],
    projectDir,
    missingCredentialsEnv,
    requiredMessage,
  );

  const configuredEnv = {
    ...missingCredentialsEnv,
    DB_DATABASE: join(projectDir, 'database', 'admin-production-bootstrap.sqlite'),
    BOOTSTRAP_ADMIN_NAME: 'Generated Production Admin',
    BOOTSTRAP_ADMIN_EMAIL: 'generated-production-admin@example.test',
    BOOTSTRAP_ADMIN_PASSWORD: 'generated-production-admin-password-123',
  };
  await run('npm', ['run', 'migrate'], projectDir, configuredEnv);
  await run(process.execPath, ['-e',
    "const Database = require('better-sqlite3'); const db = new Database(process.env.DB_DATABASE); const user = db.prepare('SELECT name, email, password, role FROM users WHERE email = ?').get('generated-production-admin@example.test'); db.close(); if (!user || user.role !== 'admin' || user.name !== 'Generated Production Admin' || user.password === process.env.BOOTSTRAP_ADMIN_PASSWORD) process.exit(2);",
  ], projectDir, configuredEnv);
  console.log('✔ admin-app: production migration menolak bootstrap kosong dan membuat admin dari kredensial valid.');
}


async function runCapture(command, args, cwd, env = process.env) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });
    let output = '';
    child.stdout?.on('data', (chunk) => { output += chunk.toString(); });
    child.stderr?.on('data', (chunk) => { output += chunk.toString(); });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolvePromise(output);
      else reject(new Error(command + ' ' + args.join(' ') + ' gagal (code=' + code + ', signal=' + signal + '): ' + output));
    });
  });
}

async function verifyProductionBootstrap(projectDir, starter) {
  const appKey = 'generated-smoke-production-app-key-32-characters';
  const prefix = starter.replace(/-app$/, '');
  const missingCredentialsEnv = {
    ...process.env,
    APP_ENV: 'production',
    APP_KEY: appKey,
    DB_CONNECTION: 'sqlite',
    DB_DATABASE: join(projectDir, 'database', prefix + '-production-missing.sqlite'),
  };
  delete missingCredentialsEnv.BOOTSTRAP_ADMIN_EMAIL;
  delete missingCredentialsEnv.BOOTSTRAP_ADMIN_PASSWORD;

  const requiredMessage = 'BOOTSTRAP_ADMIN_EMAIL dan BOOTSTRAP_ADMIN_PASSWORD';
  await runExpectFailure('npm', ['run', 'migrate'], projectDir, missingCredentialsEnv, requiredMessage);

  const email = 'generated-' + prefix + '-admin@example.test';
  const configuredEnv = {
    ...missingCredentialsEnv,
    DB_DATABASE: join(projectDir, 'database', prefix + '-production-bootstrap.sqlite'),
    BOOTSTRAP_ADMIN_NAME: 'Generated Production Admin',
    BOOTSTRAP_ADMIN_EMAIL: email,
    BOOTSTRAP_ADMIN_PASSWORD: 'generated-production-admin-password-123',
  };
  await run('npm', ['run', 'migrate'], projectDir, configuredEnv);
  await run(process.execPath, ['-e',
    "const Database = require('better-sqlite3'); const db = new Database(process.env.DB_DATABASE); const user = db.prepare('SELECT name, email, password, role FROM users WHERE email = ?').get(process.env.BOOTSTRAP_ADMIN_EMAIL); db.close(); if (!user || user.role !== 'admin' || user.name !== 'Generated Production Admin' || user.password === process.env.BOOTSTRAP_ADMIN_PASSWORD) process.exit(2);",
  ], projectDir, configuredEnv);
  console.log('✔ ' + starter + ': production migration menolak bootstrap kosong dan membuat admin dengan password hash.');
}


async function verifyApiProductionTokenProvisioning(projectDir) {
  const runtimeEnv = {
    ...process.env,
    APP_ENV: 'production',
    DB_CONNECTION: 'sqlite',
    DB_DATABASE: join(projectDir, 'database', 'api-production-token.sqlite'),
  };
  await run('npm', ['run', 'migrate'], projectDir, runtimeEnv);
  const output = await runCapture(
    'npm',
    ['run', 'token:create', '--', '--name', 'Generated Production Smoke', '--user-id', '73'],
    projectDir,
    runtimeEnv,
  );
  const token = /^TOKEN=(qrv_[A-Za-z0-9_-]+)$/m.exec(output)?.[1];
  if (!token) throw new Error('api-app token:create tidak menampilkan token satu kali dengan format yang diharapkan.');
  await run(process.execPath, ['-e',
    "const { createHash } = require('node:crypto'); const Database = require('better-sqlite3'); const db = new Database(process.env.DB_DATABASE); const row = db.prepare('SELECT name, token_hash, user_id FROM api_tokens WHERE name = ?').get('Generated Production Smoke'); db.close(); const hash = createHash('sha256').update(process.env.GENERATED_TOKEN, 'utf8').digest('hex'); if (!row || row.user_id !== 73 || row.token_hash !== hash || row.token_hash === process.env.GENERATED_TOKEN) process.exit(2);",
  ], projectDir, { ...runtimeEnv, GENERATED_TOKEN: token });
  console.log('✔ api-app: token production dibuat lewat CLI, hanya hash SHA-256 tersimpan, dan token mentah ditangkap sekali oleh smoke.');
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
      'lms-app': ['/', '/courses/membangun-aplikasi-quoravel', '/login', '/instructor/courses', '/learn'],
      'ecommerce-app': ['/', '/products/1', '/cart', '/orders', '/admin/orders', '/login'],
      'frontend-app': ['/'],
      'saas-app': ['/', '/login', '/dashboard', '/teams/1', '/billing'],
      'crm-app': ['/', '/login', '/dashboard', '/teams/1'],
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

    await verifyGeneratedDomainWorkflows(entry, baseUrl, projectDir, env);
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

function createSessionClient(baseUrl) {
  const cookies = new Map();
  async function request(path, options = {}) {
    const headers = new Headers(options.headers ?? {});
    if (cookies.size) headers.set('cookie', [...cookies].map(([k, v]) => k + '=' + v).join('; '));
    const response = await fetch(baseUrl + path, { ...options, headers, redirect: 'manual' });
    const setCookies = response.headers.getSetCookie?.() ?? (response.headers.get('set-cookie') ? [response.headers.get('set-cookie')] : []);
    for (const cookie of setCookies) {
      const pair = cookie.split(';', 1)[0], i = pair.indexOf('=');
      if (i > 0) cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return response;
  }
  return { request };
}
async function readCsrfToken(response, label) {
  const html = await response.text();
  const match = /name=["']_token["'][^>]*value=["']([^"']+)["']|value=["']([^"']+)["'][^>]*name=["']_token["']/.exec(html);
  const token = match?.[1] ?? match?.[2];
  if (!token) throw new Error(label + ' tidak merender token CSRF.');
  return { html, token };
}
async function postForm(client, path, values) {
  return client.request(path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values) });
}
async function verifyAdminSessionWorkflow(baseUrl) {
  const admin = createSessionClient(baseUrl);
  const login = await readCsrfToken(await admin.request('/login'), 'admin-app login');
  const signedIn = await postForm(admin, '/login', { _token: login.token, email: 'admin@quoravel.dev', password: 'password' });
  if (signedIn.status !== 302) throw new Error('admin-app login admin tidak berhasil.');
  const dashboard = await admin.request('/');
  if (dashboard.status !== 200 || !(await dashboard.text()).includes('Dashboard')) {
    throw new Error('admin-app harus mengizinkan administrator melihat dashboard.');
  }
  const users = await readCsrfToken(await admin.request('/admin/users'), 'admin-app users');
  const email = 'generated-admin-smoke@example.test';
  const created = await postForm(admin, '/admin/users', { _token: users.token, name: 'Generated Smoke User', email, password: 'generated-password-123', role: 'member' });
  if (created.status !== 302) throw new Error('admin-app gagal membuat pengguna.');
  const listing = await readCsrfToken(await admin.request('/admin/users'), 'admin-app users after create');
  if (!listing.html.includes(email)) throw new Error('admin-app tidak menyimpan pengguna hasil create.');
  const index = listing.html.indexOf(email);
  const id = /action=["']\/admin\/users\/(\d+)\/delete["']/.exec(listing.html.slice(index))?.[1];
  if (!id) throw new Error('admin-app tidak merender aksi hapus pengguna hasil smoke.');
  const deleted = await postForm(admin, '/admin/users/' + id + '/delete', { _token: listing.token });
  if (deleted.status !== 302) throw new Error('admin-app gagal menghapus pengguna.');
  const afterDelete = await admin.request('/admin/users');
  if (afterDelete.status !== 200 || (await afterDelete.text()).includes(email)) throw new Error('admin-app tidak menghapus pengguna dari database.');
  const member = createSessionClient(baseUrl);
  const memberLogin = await readCsrfToken(await member.request('/login'), 'admin-app member login');
  const memberSignedIn = await postForm(member, '/login', { _token: memberLogin.token, email: 'member@quoravel.dev', password: 'password' });
  if (memberSignedIn.status !== 302) throw new Error('admin-app login member gagal.');
  if ((await member.request('/')).status !== 403) {
    throw new Error('admin-app membocorkan dashboard admin kepada member yang sudah login.');
  }
  if ((await member.request('/admin/users')).status !== 302) throw new Error('admin-app tidak membatasi route admin untuk member.');
  console.log('✔ admin-app: session login, role access, create/delete user dan persistence lulus.');
}
async function verifyAuthSessionWorkflow(baseUrl) {
  const client = createSessionClient(baseUrl);
  const register = await readCsrfToken(await client.request('/register'), 'auth-app register');
  const originalEmail = 'generated-auth-smoke@example.test';
  const registered = await postForm(client, '/register', { _token: register.token, name: 'Generated Auth User', email: originalEmail, password: 'initial-password-123' });
  if (registered.status !== 302) throw new Error('auth-app gagal mendaftarkan pengguna.');
  const account = await readCsrfToken(await client.request('/account'), 'auth-app account');
  if (!account.html.includes(originalEmail)) throw new Error('auth-app tidak menyimpan akun hasil registrasi.');
  const updatedEmail = 'generated-auth-updated@example.test';
  const profile = await postForm(client, '/account', { _token: account.token, name: 'Generated Auth Updated', email: updatedEmail });
  if (profile.status !== 302) throw new Error('auth-app gagal memperbarui profil.');
  const updated = await readCsrfToken(await client.request('/account'), 'auth-app updated account');
  if (!updated.html.includes(updatedEmail) || !updated.html.includes('Generated Auth Updated')) throw new Error('auth-app tidak menyimpan perubahan profil.');
  const password = await postForm(client, '/account/password', { _token: updated.token, current_password: 'initial-password-123', password: 'updated-password-456' });
  if (password.status !== 302) throw new Error('auth-app gagal memperbarui password.');
  if ((await postForm(client, '/logout', { _token: updated.token })).status !== 302) throw new Error('auth-app gagal logout.');
  if ((await client.request('/account')).status !== 302) throw new Error('auth-app masih mengizinkan akses setelah logout.');
  const login = await readCsrfToken(await client.request('/login'), 'auth-app relogin');
  const relogged = await postForm(client, '/login', { _token: login.token, email: updatedEmail, password: 'updated-password-456' });
  if (relogged.status !== 302) throw new Error('auth-app tidak menerima password baru untuk login.');
  const finalAccount = await client.request('/account');
  if (finalAccount.status !== 200 || !(await finalAccount.text()).includes(updatedEmail)) throw new Error('auth-app gagal memulihkan sesi dengan kredensial baru.');
  console.log('✔ auth-app: registration, session, profile/password update, logout dan relogin lulus.');
}

async function loginSession(client, email, password, label) {
  const login = await readCsrfToken(await client.request('/login'), label + ' login');
  const response = await postForm(client, '/login', { _token: login.token, email, password });
  if (response.status !== 302) throw new Error(label + ' gagal login sebagai ' + email + '.');
  return response;
}

async function verifyBlogOwnershipWorkflow(baseUrl) {
  const author = createSessionClient(baseUrl);
  await loginSession(author, 'author@quoravel.dev', 'password', 'blog-app author');
  const editor = await readCsrfToken(await author.request('/admin/posts/new'), 'blog-app new post');
  const title = 'Generated Blog Ownership Smoke';
  const created = await postForm(author, '/admin/posts', {
    _token: editor.token, title, excerpt: 'Generated project workflow', body: 'Original body', published: '',
  });
  if (created.status !== 302) throw new Error('blog-app gagal membuat post milik author.');

  const listing = await readCsrfToken(await author.request('/admin'), 'blog-app author listing');
  const titleIndex = listing.html.indexOf(title);
  const postId = /href=["']\/admin\/posts\/(\d+)\/edit["']/.exec(listing.html.slice(titleIndex))?.[1];
  if (titleIndex < 0 || !postId) throw new Error('blog-app tidak menampilkan post hasil create beserta tautan edit.');
  const postSlug = listing.html.split('href="/posts/')[1]?.split('"')[0];
  if (!postSlug) throw new Error('blog-app tidak menampilkan tautan publik untuk draft.');

  const anonymous = createSessionClient(baseUrl);
  const anonymousDraft = await anonymous.request('/posts/' + postSlug);
  if (anonymousDraft.status !== 404) throw new Error('blog-app membocorkan draft kepada pengunjung anonim.');

  const otherAuthor = createSessionClient(baseUrl);
  await loginSession(otherAuthor, 'other-author@quoravel.dev', 'password', 'blog-app other author');
  const otherAuthorDraft = await otherAuthor.request('/posts/' + postSlug);
  if (otherAuthorDraft.status !== 404) throw new Error('blog-app membocorkan draft kepada pengguna yang bukan pemilik.');
  const ownerDraft = await author.request('/posts/' + postSlug);
  if (ownerDraft.status !== 200 || !(await ownerDraft.text()).includes(title)) throw new Error('blog-app harus mengizinkan pemilik melihat draft miliknya.');
  const deniedEdit = await otherAuthor.request('/admin/posts/' + postId + '/edit');
  if (deniedEdit.status !== 302 || deniedEdit.headers.get('location') !== '/admin') {
    throw new Error('blog-app tidak menolak halaman edit post milik penulis lain.');
  }
  const otherListing = await readCsrfToken(await otherAuthor.request('/admin'), 'blog-app other author listing');
  if (otherListing.html.includes(title)) {
    throw new Error('blog-app membocorkan judul draft penulis lain melalui daftar admin.');
  }
  const admin = createSessionClient(baseUrl);
  await loginSession(admin, 'admin@quoravel.dev', 'password', 'blog-app administrator');
  const adminListing = await readCsrfToken(await admin.request('/admin'), 'blog-app administrator listing');
  if (!adminListing.html.includes(title)) {
    throw new Error('blog-app harus menampilkan draft semua penulis kepada administrator.');
  }
  const deniedUpdate = await postForm(otherAuthor, '/admin/posts/' + postId, {
    _token: otherListing.token, title: 'Unauthorized Blog Edit', excerpt: '', body: 'tampered body', published: 'on',
  });
  if (deniedUpdate.status !== 302) throw new Error('blog-app gagal menolak POST update lintas pemilik.');
  const deniedDelete = await postForm(otherAuthor, '/admin/posts/' + postId + '/delete', { _token: otherListing.token });
  if (deniedDelete.status !== 302) throw new Error('blog-app gagal menolak POST delete lintas pemilik.');

  const authorListing = await readCsrfToken(await author.request('/admin'), 'blog-app verify ownership');
  if (!authorListing.html.includes(title) || authorListing.html.includes('Unauthorized Blog Edit')) {
    throw new Error('blog-app mengubah atau menghapus post setelah percobaan akses lintas pemilik.');
  }
  const updated = await postForm(author, '/admin/posts/' + postId, {
    _token: authorListing.token, title: 'Generated Blog Ownership Updated', excerpt: 'Updated', body: 'Updated body', published: 'on',
  });
  if (updated.status !== 302) throw new Error('blog-app gagal mengizinkan author mengubah post miliknya.');
  const afterUpdate = await readCsrfToken(await author.request('/admin'), 'blog-app after update');
  if (!afterUpdate.html.includes('Generated Blog Ownership Updated')) {
    throw new Error('blog-app tidak menyimpan perubahan post milik author.');
  }
  const deleted = await postForm(author, '/admin/posts/' + postId + '/delete', { _token: afterUpdate.token });
  if (deleted.status !== 302) throw new Error('blog-app gagal mengizinkan author menghapus post miliknya.');
  const afterDelete = await author.request('/admin');
  if ((await afterDelete.text()).includes('Generated Blog Ownership Updated')) {
    throw new Error('blog-app tidak menghapus post milik author dari database.');
  }
  console.log('✔ blog-app: anonymous/non-owner draft denial, owner draft access, author CRUD, cross-owner edit/delete denial dan persistence lulus.');
}

async function verifyEcommerceCheckoutWorkflow(baseUrl) {
  const invalidQuantityShopper = createSessionClient(baseUrl);
  const invalidQuantityProduct = await readCsrfToken(
    await invalidQuantityShopper.request('/products/1'),
    'ecommerce-app fractional quantity product',
  );
  const fractionalQuantity = await postForm(invalidQuantityShopper, '/cart', {
    _token: invalidQuantityProduct.token, product_id: '1', quantity: '1.5',
  });
  if (fractionalQuantity.status !== 302) throw new Error('ecommerce-app harus menolak kuantitas pecahan dengan redirect aman.');
  const invalidQuantityCart = await invalidQuantityShopper.request('/cart');
  const invalidQuantityHtml = await invalidQuantityCart.text();
  if (invalidQuantityCart.status !== 200 || invalidQuantityHtml.includes('Kaos Quoravel')) {
    throw new Error('ecommerce-app memasukkan kuantitas pecahan ke keranjang; keranjang harus tetap kosong.');
  }

  const shoppers = [createSessionClient(baseUrl), createSessionClient(baseUrl)];
  const csrfTokens = [];
  for (const [index, shopper] of shoppers.entries()) {
    await loginSession(shopper, 'buyer@quoravel.dev', 'password', 'ecommerce-app shopper ' + index);
    const product = await readCsrfToken(await shopper.request('/products/1'), 'ecommerce-app product');
    csrfTokens.push(product.token);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const added = await postForm(shopper, '/cart', {
        _token: product.token, product_id: '1', quantity: '10',
      });
      if (added.status !== 302) throw new Error('ecommerce-app gagal menambahkan produk ke keranjang.');
    }
    const cart = await shopper.request('/cart');
    const cartHtml = await cart.text();
    if (cart.status !== 200 || !cartHtml.includes('Kaos Quoravel') || !cartHtml.includes('2.400.000')) {
      throw new Error('ecommerce-app tidak menghitung keranjang 20 unit dengan total yang benar.');
    }
  }

  const checkouts = await Promise.all(shoppers.map((shopper, index) =>
    postForm(shopper, '/checkout', { _token: csrfTokens[index] }),
  ));
  if (checkouts.some((response) => response.status !== 302)) {
    throw new Error('ecommerce-app checkout mengembalikan status yang tidak diharapkan.');
  }
  const destinations = checkouts.map((response) => response.headers.get('location'));
  if (destinations.filter((value) => value === '/orders').length !== 1
    || destinations.filter((value) => value === '/cart').length !== 1) {
    throw new Error('ecommerce-app harus menerima tepat satu checkout dan menolak checkout yang kehabisan stok; hasil: ' + destinations.join(', '));
  }

  const orders = await shoppers[0].request('/orders');
  const ordersHtml = await orders.text();
  const orderIds = [...ordersHtml.matchAll(/<h2>#(\d+)<\/h2>/g)].map((match) => match[1]);
  if (orders.status !== 200 || orderIds.length !== 1 || !ordersHtml.includes('Kaos Quoravel × 20')) {
    throw new Error('ecommerce-app harus menyimpan tepat satu order beserta item dan kuantitasnya.');
  }
  const productAfter = await shoppers[0].request('/products/1');
  const productHtml = await productAfter.text();
  if (!productHtml.includes('Stok tersedia: 5')) {
    throw new Error('ecommerce-app tidak menjaga stok akhir 5 setelah satu checkout 20 unit.');
  }
  const failedIndex = destinations.indexOf('/cart');
  const failedCart = await shoppers[failedIndex].request('/cart');
  const failedCartHtml = await failedCart.text();
  if (!failedCartHtml.includes('Kaos Quoravel')) {
    throw new Error('ecommerce-app menghapus cart dari checkout yang gagal.');
  }
  if (!failedCartHtml.includes('Stok "Kaos Quoravel" tidak mencukupi.')) {
    throw new Error('ecommerce-app tidak menampilkan pesan stok yang terkontrol untuk checkout yang ditolak.');
  }
  console.log('✔ ecommerce-app: cart, checkout bersamaan, satu order persisten, stok atomik dan cart gagal dipertahankan lulus.');
}

async function verifySaasTeamWorkflow(baseUrl) {
  const owner = createSessionClient(baseUrl);
  await loginSession(owner, 'owner@quoravel.dev', 'password', 'saas-app owner');
  const dashboard = await readCsrfToken(await owner.request('/dashboard'), 'saas-app dashboard');
  const oversizedName = 'x'.repeat(81);
  const rejectedName = await postForm(owner, '/teams', { _token: dashboard.token, name: oversizedName });
  if (rejectedName.status !== 302) throw new Error('saas-app tidak menolak nama tim yang melebihi 80 karakter.');
  const afterRejectedName = await owner.request('/dashboard');
  if ((await afterRejectedName.text()).includes(oversizedName)) {
    throw new Error('saas-app menyimpan nama tim yang melebihi batas 80 karakter.');
  }
  const invalidTeamId = await owner.request('/teams/not-a-number');
  if (invalidTeamId.status !== 302 || new URL(invalidTeamId.headers.get('location') ?? '/', baseUrl).pathname !== '/dashboard') {
    throw new Error('saas-app tidak menangani ID tim yang malformed secara aman.');
  }
  const teamName = 'Generated SaaS Smoke Team';
  const created = await postForm(owner, '/teams', { _token: dashboard.token, name: teamName });
  if (created.status !== 302) throw new Error('saas-app gagal membuat tim baru.');
  const ownerDashboard = await readCsrfToken(await owner.request('/dashboard'), 'saas-app owner dashboard');
  const teamLinks = [...ownerDashboard.html.matchAll(/<a href=["']\/teams\/(\d+)["'][^>]*>([^<]*)<\/a>/g)];
  const teamId = teamLinks.find((match) => match[2].trim() === teamName)?.[1];
  if (!teamId) {
    throw new Error('saas-app tidak menemukan tautan dashboard yang tepat untuk tim baru "' + teamName
      + '". Tautan tim yang dirender: ' + JSON.stringify(teamLinks.map((match) => ({ id: match[1], label: match[2] }))));
  }
  const teamPage = await owner.request('/teams/' + teamId);
  if (teamPage.status !== 200 || !(await teamPage.text()).includes('peran Anda: owner')) {
    throw new Error('saas-app tidak menetapkan pembuat tim sebagai owner.');
  }

  const member = createSessionClient(baseUrl);
  await loginSession(member, 'member@quoravel.dev', 'password', 'saas-app member');
  const memberTeam = await member.request('/teams/' + teamId);
  if (memberTeam.status !== 302 || new URL(memberTeam.headers.get('location') ?? '/', baseUrl).pathname !== '/dashboard') {
    throw new Error('saas-app gagal menolak member non-anggota: status=' + memberTeam.status
      + ', location=' + String(memberTeam.headers.get('location')) + '.');
  }

  const memberBilling = await readCsrfToken(await member.request('/billing'), 'saas-app member billing');
  const deniedPlan = await postForm(member, '/billing/1/plan', { _token: memberBilling.token, plan: 'free' });
  if (deniedPlan.status !== 302 || deniedPlan.headers.get('location') !== '/billing') {
    throw new Error('saas-app tidak menolak perubahan paket oleh member.');
  }
  const ownerBilling = await readCsrfToken(await owner.request('/billing'), 'saas-app owner billing');
  if (!ownerBilling.html.includes('Paket aktif: pro')) {
    throw new Error('saas-app mengubah paket setelah percobaan perubahan oleh member.');
  }
  const ownerPlan = await postForm(owner, '/billing/1/plan', { _token: ownerBilling.token, plan: 'enterprise' });
  if (ownerPlan.status !== 302) throw new Error('saas-app gagal mengizinkan owner mengubah paket.');
  const updatedBilling = await owner.request('/billing');
  if (!(await updatedBilling.text()).includes('Paket aktif: enterprise')) {
    throw new Error('saas-app tidak menyimpan perubahan paket oleh owner.');
  }
  console.log('✔ saas-app: create team, owner membership, private-team denial dan owner-only plan update lulus.');
}

async function assertLmsDatabaseCounts(projectDir, runtimeEnv, courseSlug, lessonId, expectedEnrollments, expectedProgress) {
  const env = {
    ...runtimeEnv,
    GENERATED_LMS_COURSE_SLUG: courseSlug,
    GENERATED_LMS_LESSON_ID: String(lessonId),
    GENERATED_LMS_EXPECTED_ENROLLMENTS: String(expectedEnrollments),
    GENERATED_LMS_EXPECTED_PROGRESS: String(expectedProgress),
  };
  const assertion = [
    "const Database = require('better-sqlite3');",
    "const db = new Database(process.env.DB_DATABASE);",
    "const course = db.prepare('SELECT id FROM courses WHERE slug = ?').get(process.env.GENERATED_LMS_COURSE_SLUG);",
    "const learner = db.prepare('SELECT id FROM users WHERE email = ?').get('learner@quoravel.dev');",
    "if (!course || !learner) process.exit(2);",
    "const enrollment = db.prepare('SELECT count(*) AS count FROM enrollments WHERE course_id = ? AND learner_id = ?').get(course.id, learner.id);",
    "const progress = db.prepare('SELECT count(*) AS count FROM lesson_progress WHERE lesson_id = ? AND learner_id = ?').get(Number(process.env.GENERATED_LMS_LESSON_ID), learner.id);",
    "db.close();",
    "if (enrollment.count !== Number(process.env.GENERATED_LMS_EXPECTED_ENROLLMENTS) || progress.count !== Number(process.env.GENERATED_LMS_EXPECTED_PROGRESS)) process.exit(3);",
  ].join(' ');
  await run(process.execPath, ['-e', assertion], projectDir, env);
}

async function verifyCrmWorkflow(baseUrl, projectDir, runtimeEnv) {
  const owner = createSessionClient(baseUrl);
  await loginSession(owner, 'owner@quoravel.dev', 'password', 'crm-app owner');
  const initial = await readCsrfToken(await owner.request('/teams/1'), 'crm owner workspace');
  if (!initial.html.includes('Acme CRM')) throw new Error('crm-app gagal membuka workspace owner.');
  const company = await postForm(owner, '/teams/1/companies', { _token: initial.token, name: 'Generated CRM Company', website: 'https://crm.example.test', industry: 'Software' });
  if (company.status !== 302) throw new Error('crm-app gagal membuat perusahaan.');
  const afterCompany = await readCsrfToken(await owner.request('/teams/1'), 'crm company workspace');
  if (!afterCompany.html.includes('Generated CRM Company')) throw new Error('crm-app tidak menyimpan perusahaan.');
  const contact = await postForm(owner, '/teams/1/contacts', { _token: afterCompany.token, name: 'Generated CRM Contact', email: 'contact@example.test', phone: '+628123456789', title: 'Buyer', company_id: '2' });
  if (contact.status !== 302) throw new Error('crm-app gagal membuat kontak.');
  const afterContact = await readCsrfToken(await owner.request('/teams/1'), 'crm contact workspace');
  const deal = await postForm(owner, '/teams/1/deals', { _token: afterContact.token, title: 'Generated CRM Deal', amount: '1250000', currency: 'IDR', stage: 'lead', contact_id: '2' });
  if (deal.status !== 302) throw new Error('crm-app gagal membuat deal.');
  const afterDeal = await readCsrfToken(await owner.request('/teams/1'), 'crm deal workspace');
  const stage = await postForm(owner, '/teams/1/deals/stage', { _token: afterDeal.token, deal_id: '2', stage: 'proposal' });
  if (stage.status !== 302) throw new Error('crm-app gagal mengubah tahap deal.');
  const afterStage = await readCsrfToken(await owner.request('/teams/1'), 'crm stage workspace');
  const activity = await postForm(owner, '/teams/1/activities', { _token: afterStage.token, kind: 'meeting', subject: 'Generated CRM meeting', contact_id: '2', deal_id: '2' });
  if (activity.status !== 302) throw new Error('crm-app gagal mencatat aktivitas.');
  const finalPage = await readCsrfToken(await owner.request('/teams/1'), 'crm final workspace');
  for (const expected of ['Generated CRM Company', 'Generated CRM Contact', 'Generated CRM Deal', 'Generated CRM meeting', 'proposal']) {
    if (!finalPage.html.includes(expected)) throw new Error('crm-app tidak menampilkan workflow: ' + expected);
  }
  const outsider = createSessionClient(baseUrl);
  await loginSession(outsider, 'other@quoravel.dev', 'password', 'crm-app other tenant');
  const foreignPage = await readCsrfToken(await outsider.request('/teams/2'), 'crm foreign workspace');
  const foreignCompany = await postForm(outsider, '/teams/2/companies', { _token: foreignPage.token, name: 'Foreign Tenant Company' });
  if (foreignCompany.status !== 302) throw new Error('crm-app gagal menyiapkan foreign-tenant fixture.');
  const denied = await outsider.request('/teams/1');
  if (denied.status !== 302 || new URL(denied.headers.get('location') ?? '/', baseUrl).pathname !== '/dashboard') {
    throw new Error('crm-app tidak menolak akses workspace lintas tenant.');
  }
  const crossTenantRelation = await postForm(owner, '/teams/1/contacts', { _token: finalPage.token, name: 'Cross Tenant Rejected', email: 'foreign@example.test', company_id: '3' });
  if (crossTenantRelation.status !== 302) throw new Error('crm-app gagal menolak relasi perusahaan lintas tenant.');
  const afterReject = await owner.request('/teams/1');
  if ((await afterReject.text()).includes('Cross Tenant Rejected')) throw new Error('crm-app menyimpan relasi perusahaan lintas tenant.');
  await run(process.execPath, ['-e',
    "const Database = require('better-sqlite3'); const db = new Database(process.env.DB_DATABASE); const history = db.prepare('SELECT from_stage, to_stage FROM deal_stage_history WHERE deal_id = 2 ORDER BY id').all(); const activity = db.prepare('SELECT subject FROM activities WHERE deal_id = 2').get(); db.close(); if (history.length !== 2 || history[1].from_stage !== 'lead' || history[1].to_stage !== 'proposal' || activity?.subject !== 'Generated CRM meeting') process.exit(2);",
  ], projectDir, runtimeEnv);
  console.log('✔ crm-app: company/contact/deal, stage history, activity dan tenant isolation lulus.');
}

async function verifyLmsWorkflow(baseUrl, projectDir, runtimeEnv) {
  const instructor = createSessionClient(baseUrl);
  await loginSession(instructor, 'instructor@quoravel.dev', 'password', 'lms-app instructor');
  const dashboard = await readCsrfToken(await instructor.request('/instructor/courses'), 'lms instructor courses');
  const created = await postForm(instructor, '/instructor/courses', {
    _token: dashboard.token,
    title: 'Generated LMS Workflow',
    summary: 'Course created by generated project smoke test.',
  });
  if (created.status !== 302) throw new Error('lms-app gagal membuat kursus oleh instruktur.');
  const refreshed = await readCsrfToken(await instructor.request('/instructor/courses'), 'lms instructor refreshed courses');
  if (!refreshed.html.includes('Generated LMS Workflow')) throw new Error('lms-app tidak menyimpan kursus baru.');
  const createdCourseIndex = refreshed.html.indexOf('Generated LMS Workflow');
  const courseLink = [...refreshed.html.slice(createdCourseIndex).matchAll(/href=["']\/instructor\/courses\/(\d+)\/lessons["']/g)][0];
  if (createdCourseIndex < 0 || !courseLink) throw new Error('lms-app tidak menampilkan tautan pengelolaan materi untuk kursus yang baru dibuat.');
  const courseId = courseLink[1];
  const lessonsPage = await readCsrfToken(await instructor.request('/instructor/courses/' + courseId + '/lessons'), 'lms instructor lessons');
  const added = await postForm(instructor, '/instructor/courses/' + courseId + '/lessons', {
    _token: lessonsPage.token, title: 'Lesson smoke', body: 'Protected lesson body.', position: '1',
  });
  if (added.status !== 302) throw new Error('lms-app gagal membuat materi.');
  const publicDraftCatalog = await (await fetch(baseUrl + '/')).text();
  if (publicDraftCatalog.includes('Generated LMS Workflow')) throw new Error('lms-app membocorkan kursus draft ke katalog publik.');
  const publishPage = await readCsrfToken(await instructor.request('/instructor/courses'), 'lms instructor publish');
  const published = await postForm(instructor, '/instructor/courses/' + courseId + '/publish', { _token: publishPage.token });
  if (published.status !== 302) throw new Error('lms-app gagal memublikasikan kursus.');

  const publicHome = await instructor.request('/');
  const publicHtml = await publicHome.text();
  const courseHref = [...publicHtml.matchAll(/href=["'](\/courses\/[^"']+)["'][^>]*>Generated LMS Workflow/g)][0]?.[1];
  if (!courseHref) throw new Error('lms-app tidak menghasilkan URL publik untuk kursus yang baru dipublikasikan.');
  const anonymousCoursePage = await fetch(baseUrl + courseHref);
  const anonymousCourseHtml = await anonymousCoursePage.text();
  if (anonymousCoursePage.status !== 200 || anonymousCourseHtml.includes('Protected lesson body.')) {
    throw new Error('lms-app membocorkan isi lesson ke pengunjung publik.');
  }
  const coursePage = await instructor.request(courseHref);
  const courseHtml = await coursePage.text();
  const lessonId = [...courseHtml.matchAll(/\/learn\/[^/]+\/(\d+)/g)][0]?.[1];
  if (!lessonId) throw new Error('lms-app tidak merender lesson link setelah publikasi.');

  const learner = createSessionClient(baseUrl);
  await loginSession(learner, 'learner@quoravel.dev', 'password', 'lms-app learner');
  const learnerNav = await readCsrfToken(await learner.request('/learn'), 'lms learner authorization');
  const deniedAuthoring = await postForm(learner, '/instructor/courses', {
    _token: learnerNav.token, title: 'Forbidden course', summary: 'Learner must not author courses.',
  });
  if (deniedAuthoring.status !== 403) throw new Error('lms-app mengizinkan learner membuat kursus.');
  const protectedBeforeEnrollment = await learner.request('/learn/' + courseHref.split('/').pop() + '/' + lessonId);
  if (protectedBeforeEnrollment.status !== 403) throw new Error('lms-app membuka materi sebelum enrollment.');
  const learnerCourse = await readCsrfToken(await learner.request(courseHref), 'lms learner course detail');
  const courseSlug = courseHref.slice('/courses/'.length);
  await assertLmsDatabaseCounts(projectDir, runtimeEnv, courseSlug, lessonId, 0, 0);
  const concurrentEnrollments = await Promise.all([1, 2, 3].map(() => postForm(learner, '/courses/' + courseSlug + '/enroll', { _token: learnerCourse.token })));
  if (concurrentEnrollments.some((response) => response.status !== 302)) {
    throw new Error('lms-app gagal menangani enrollment pertama yang bersamaan: ' + concurrentEnrollments.map((response) => response.status).join(', '));
  }
  await assertLmsDatabaseCounts(projectDir, runtimeEnv, courseSlug, lessonId, 1, 0);
  const learnerDashboard = await learner.request('/learn');
  const dashboardHtml = await learnerDashboard.text();
  if (learnerDashboard.status !== 200 || !dashboardHtml.includes('Generated LMS Workflow') || !dashboardHtml.includes('0/1 materi selesai')) {
    throw new Error('lms-app tidak menampilkan enrollment dan progres awal pada learner dashboard.');
  }
  const lesson = await learner.request('/learn/' + courseHref.split('/').pop() + '/' + lessonId);
  if (lesson.status !== 200 || !(await lesson.text()).includes('Protected lesson body.')) {
    throw new Error('lms-app tidak membuka materi setelah enrollment.');
  }
  const lessonPage = await readCsrfToken(await learner.request('/learn/' + courseHref.split('/').pop() + '/' + lessonId), 'lms learner lesson');
  const concurrentCompletions = await Promise.all([1, 2, 3].map(() => postForm(learner, '/learn/' + courseHref.split('/').pop() + '/' + lessonId + '/complete', { _token: lessonPage.token })));
  if (concurrentCompletions.some((response) => response.status !== 302)) {
    throw new Error('lms-app gagal menangani completion pertama yang bersamaan: ' + concurrentCompletions.map((response) => response.status).join(', '));
  }
  await assertLmsDatabaseCounts(projectDir, runtimeEnv, courseSlug, lessonId, 1, 1);
  const completedPage = await learner.request('/learn/' + courseHref.split('/').pop() + '/' + lessonId);
  if (!(await completedPage.text()).includes('Materi sudah diselesaikan.')) throw new Error('lms-app tidak menampilkan progres selesai.');
  const completedDashboard = await learner.request('/learn');
  if (!(await completedDashboard.text()).includes('1/1 materi selesai')) throw new Error('lms-app tidak memperbarui progres pada learner dashboard.');
  console.log('✔ lms-app: instructor authoring, publish, enrollment gate, protected lesson dan progress tracking lulus.');
}

async function verifyGeneratedDomainWorkflows(entry, baseUrl, projectDir, runtimeEnv) {
  async function expectStatus(response, expected, label) {
    if (response.status !== expected) {
      throw new Error(entry.starter + ' ' + label + ' mengembalikan HTTP ' + response.status
        + ', seharusnya ' + expected + '.');
    }
  }

  if (entry.starter === 'admin-app') await verifyAdminSessionWorkflow(baseUrl);
  if (entry.starter === 'blog-app') await verifyBlogOwnershipWorkflow(baseUrl);
  if (entry.starter === 'lms-app') await verifyLmsWorkflow(baseUrl, projectDir, runtimeEnv);
  if (entry.starter === 'ecommerce-app') await verifyEcommerceCheckoutWorkflow(baseUrl);
  if (entry.starter === 'saas-app') await verifySaasTeamWorkflow(baseUrl);
  if (entry.starter === 'crm-app') await verifyCrmWorkflow(baseUrl, projectDir, runtimeEnv);
  if (entry.starter === 'auth-app') await verifyAuthSessionWorkflow(baseUrl);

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

    const hiddenDraft = await fetch(baseUrl + '/api/posts/' + id);
    await expectStatus(hiddenDraft, 404, 'GET unpublished draft');
    const publicListing = await fetch(baseUrl + '/api/posts');
    await expectStatus(publicListing, 200, 'GET public posts');
    const publicData = await publicListing.json();
    const publicPosts = publicData.data?.data;
    if (!Array.isArray(publicPosts)) {
      throw new Error('api-app mengembalikan bentuk pagination yang tidak sesuai kontrak { data: { data: [] } }.');
    }
    if (publicPosts.some((post) => post.id === id)) {
      throw new Error('api-app membocorkan draft melalui daftar post publik.');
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

    // Simulate an existing unpublished record without adding a public write operation.
    await run(process.execPath, ['-e',
      "const Database = require('better-sqlite3'); const db = new Database(process.env.DB_DATABASE); const result = db.prepare('UPDATE posts SET published = 0 WHERE id = ?').run(Number(process.env.BACKEND_SMOKE_POST_ID)); db.close(); if (result.changes !== 1) process.exit(2);",
    ], projectDir, { ...process.env, ...runtimeEnv, BACKEND_SMOKE_POST_ID: String(id) });
    await expectStatus(await fetch(baseUrl + '/api/posts/' + id), 404, 'GET unpublished draft');
    const publicListing = await fetch(baseUrl + '/api/posts');
    await expectStatus(publicListing, 200, 'GET public posts');
    const publicData = await publicListing.json();
    if (!Array.isArray(publicData.data) || publicData.data.some((post) => post.id === id)) {
      throw new Error('backend-app membocorkan draft melalui daftar post publik.');
    }

    const deleteResponse = await fetch(baseUrl + '/api/posts/' + id, { method: 'DELETE', headers });
    await expectStatus(deleteResponse, 204, 'DELETE authenticated');
    await expectStatus(await fetch(baseUrl + '/api/posts/' + id), 404, 'GET deleted post');
    console.log('✔ backend-app: bearer authorization, create/read/delete, persistence dan draft visibility lulus.');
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
  if (entry.starter === 'admin-app') {
    await verifyAdminProductionBootstrap(projectDir);
  }
  if (entry.starter === 'api-app') {
    await verifyApiProductionTokenProvisioning(projectDir);
  }
  if (['blog-app', 'saas-app', 'ecommerce-app', 'lms-app', 'crm-app'].includes(entry.starter)) {
    await verifyProductionBootstrap(projectDir, entry.starter);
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
