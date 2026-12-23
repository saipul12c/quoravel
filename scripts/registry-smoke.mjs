import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const cwd = process.cwd();
const manifest = JSON.parse(await readFile(join(cwd, 'package.json'), 'utf8'));
const port = Number(process.env.PORT ?? 3188);
const env = {
  ...process.env,
  APP_ENV: 'test',
  PORT: String(port),
};

const server = spawn(process.execPath, ['dist/server/server.js'], {
  cwd,
  env,
  stdio: 'inherit',
});

let ready = false;
let lastError = 'belum ada respons';
const deadline = Date.now() + 60_000;

try {
  while (Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`Server hasil instalasi registry berhenti (exit ${server.exitCode}).`);
    }

    let response;
    try {
      response = await fetch(`http://127.0.0.1:${port}/_quoravel/health`);
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      await delay(500);
      continue;
    }

    if (!response.ok) {
      throw new Error(`Health endpoint mengembalikan HTTP ${response.status}.`);
    }

    const health = await response.json();
    if (health.version !== manifest.version) {
      throw new Error(`Health version ${health.version} tidak cocok dengan versi scaffold ${manifest.version}.`);
    }

    // Dashboard access requires a real session; exercise CSRF and login
    // before verifying the authenticated server-rendered page.
    const loginPage = await fetch(`http://127.0.0.1:${port}/login`);
    const loginHtml = await loginPage.text();
    const csrfToken = loginHtml.match(/name="_token" value="([^"]+)"/)?.[1];
    const initialCookie = loginPage.headers.get('set-cookie')?.split(';', 1)[0];
    if (!loginPage.ok || !csrfToken || !initialCookie) {
      throw new Error('Halaman login/CSRF hasil instalasi registry tidak merespons sesuai harapan.');
    }

    const login = await fetch(`http://127.0.0.1:${port}/login`, {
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
      throw new Error(`Login hasil instalasi registry gagal (HTTP ${login.status}).`);
    }

    const home = await fetch(`http://127.0.0.1:${port}/`, {
      headers: { cookie: authenticatedCookie },
    });
    const html = await home.text();
    if (!home.ok || !html.includes('Ekosistem Quoravel')) {
      throw new Error('Halaman SSR terautentikasi hasil instalasi registry tidak merespons sesuai harapan.');
    }

    ready = true;
    break;
  }

  if (!ready) {
    throw new Error(`Aplikasi hasil instalasi registry tidak siap dalam 60 detik: ${lastError}`);
  }

  console.log('✔ Registry smoke test berhasil: aplikasi dari npm aktif, health version cocok, dan SSR merespons.');
} finally {
  if (server.exitCode === null && server.signalCode === null) {
    await new Promise((resolve) => {
      const timeout = setTimeout(resolve, 10_000);
      timeout.unref();
      server.once('exit', () => {
        clearTimeout(timeout);
        resolve();
      });
      server.kill('SIGTERM');
    });
  }
  if (server.exitCode === null && server.signalCode === null) server.kill('SIGKILL');
}
