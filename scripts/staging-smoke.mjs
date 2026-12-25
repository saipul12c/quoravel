import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const appDir = join(root, 'starters', 'backend-app');
const tempDir = await mkdtemp(join(tmpdir(), 'quoravel-staging-'));
const database = join(tempDir, 'staging.sqlite');
const token = randomBytes(32).toString('hex');
const port = await new Promise((resolvePort, reject) => {
  const server = createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    server.close(() => resolvePort(address.port));
  });
});
const env = {
  ...process.env,
  APP_ENV: 'production',
  DB_CONNECTION: 'sqlite',
  DB_DATABASE: database,
  API_WRITE_TOKEN: token,
  PORT: String(port),
  LOG_LEVEL: 'error',
};
const cli = join(root, 'packages', 'cli', 'dist', 'bin.js');
let serverProcess;

function run(command, args, cwd, commandEnv = env) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, { cwd, env: commandEnv, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolveRun();
      else reject(new Error(`${command} ${args.join(' ')} exited with code ${code} (signal ${signal}).`));
    });
  });
}

function expectMissingTokenRejection() {
  return new Promise((resolveCheck, reject) => {
    const missingToken = { ...env };
    delete missingToken.API_WRITE_TOKEN;
    const child = spawn(process.execPath, [join(appDir, 'dist', 'server', 'server.js')], {
      cwd: appDir,
      env: missingToken,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code !== 0 && stderr.includes('API_WRITE_TOKEN')) {
        console.log('✔ Production startup rejects missing API_WRITE_TOKEN.');
        resolveCheck();
      } else {
        reject(new Error('Production server did not fail closed for the expected API_WRITE_TOKEN reason.'));
      }
    });
  });
}

async function waitForHealth(child) {
  const deadline = Date.now() + 30_000;
  let lastError;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Production server exited early (code ${child.exitCode}).`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (response.ok) return;
      lastError = new Error(`Health endpoint returned HTTP ${response.status}.`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }
  throw new Error(`Production server did not become healthy: ${lastError?.message ?? 'timeout'}`);
}

try {
  await expectMissingTokenRejection();
  await run(process.execPath, [cli, 'migrate'], appDir);
  serverProcess = spawn(process.execPath, [join(appDir, 'dist', 'server', 'server.js')], {
    cwd: appDir,
    env,
    stdio: 'inherit',
  });
  await waitForHealth(serverProcess);

  const baseUrl = `http://127.0.0.1:${port}`;
  const health = await fetch(`${baseUrl}/api/health`);
  const healthBody = await health.json();
  if (health.status !== 200 || healthBody.status !== 'ok') {
    throw new Error('Production health endpoint returned an unexpected response.');
  }

  const initialPosts = await fetch(`${baseUrl}/api/posts`);
  const initialBody = await initialPosts.json();
  if (initialPosts.status !== 200 || !Array.isArray(initialBody.data)) {
    throw new Error('Production posts read endpoint failed.');
  }

  const deniedWrite = await fetch(`${baseUrl}/api/posts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Must be rejected', body: 'No bearer token' }),
  });
  if (deniedWrite.status !== 401) {
    throw new Error(`Unauthenticated production write should return 401, got ${deniedWrite.status}.`);
  }

  const created = await fetch(`${baseUrl}/api/posts`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ title: 'Staging smoke test', body: 'Temporary production-mode record.' }),
  });
  const createdBody = await created.json();
  const id = createdBody.data?.id;
  if (created.status !== 201 || !Number.isSafeInteger(id)) {
    throw new Error(`Authenticated production write failed (HTTP ${created.status}).`);
  }

  const readBack = await fetch(`${baseUrl}/api/posts/${id}`);
  const readBackBody = await readBack.json();
  if (readBack.status !== 200 || readBackBody.data?.title !== 'Staging smoke test') {
    throw new Error('Production read-after-write check failed.');
  }

  const deleted = await fetch(`${baseUrl}/api/posts/${id}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token}` },
  });
  if (deleted.status !== 204) throw new Error(`Authenticated production delete failed (HTTP ${deleted.status}).`);

  const missing = await fetch(`${baseUrl}/api/posts/${id}`);
  if (missing.status !== 404) throw new Error(`Deleted post should return 404, got ${missing.status}.`);

  console.log('✔ Production-mode staging passed: migrations, health, database read/write/delete, bearer-token enforcement, and read-after-write.');
} finally {
  if (serverProcess && serverProcess.exitCode === null) {
    serverProcess.kill('SIGTERM');
    await Promise.race([
      new Promise((resolveExit) => serverProcess.once('exit', resolveExit)),
      new Promise((resolveDelay) => setTimeout(resolveDelay, 5_000)),
    ]);
    if (serverProcess.exitCode === null) serverProcess.kill('SIGKILL');
  }
  await rm(tempDir, { recursive: true, force: true });
}
