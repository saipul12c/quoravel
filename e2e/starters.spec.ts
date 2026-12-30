import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cli = join(root, 'packages', 'cli', 'dist', 'bin.js');
const uiStarters = [
  'admin-app',
  'auth-app',
  'blog-app',
  'lms-app',
  'crm-app',
  'default-app',
  'ecommerce-app',
  'frontend-app',
  'saas-app',
  'telwincss-app',
];

async function withStarterServer<T>(
  starter: string,
  port: number,
  callback: () => Promise<T>,
): Promise<T> {
  const appDir = join(root, 'starters', starter);
  const temporaryDirectory = await mkdtemp(join(tmpdir(), `quoravel-${starter}-`));
  const env = {
    ...process.env,
    APP_ENV: 'test',
    DB_CONNECTION: 'sqlite',
    DB_DATABASE: join(temporaryDirectory, 'starter.sqlite'),
    PORT: String(port),
  };
  let server: ChildProcess | undefined;
  let stderr = '';

  try {
    if (!['frontend-app', 'telwincss-app'].includes(starter)) {
      const migration = spawnSync(process.execPath, [cli, 'migrate'], {
        cwd: appDir,
        env,
        encoding: 'utf8',
        timeout: 60_000,
      });
      if (migration.status !== 0) {
        throw new Error(`Migrasi ${starter} gagal: ${migration.stderr || migration.stdout}`);
      }
    }

    server = spawn(process.execPath, [join(appDir, 'dist', 'server', 'server.js')], {
      cwd: appDir,
      env,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    server.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });

    const healthUrl = `http://127.0.0.1:${port}/_quoravel/health`;
    let healthy = false;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (server.exitCode !== null) {
        throw new Error(`${starter} berhenti sebelum siap: ${stderr}`);
      }
      try {
        const response = await fetch(healthUrl);
        if (response.ok) {
          healthy = true;
          break;
        }
      } catch {
        // Server belum siap menerima koneksi.
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (!healthy) throw new Error(`${starter} tidak siap dalam 30 detik: ${stderr}`);

    return await callback();
  } finally {
    if (server && server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([
        new Promise<void>((resolve) => server?.once('exit', () => resolve())),
        new Promise<void>((resolve) => setTimeout(resolve, 5_000)),
      ]);
      if (server.exitCode === null) server.kill('SIGKILL');
    }
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

const visualRoutes: Record<string, string[]> = {
  'admin-app': ['/login', '/', '/admin/users'],
  'auth-app': ['/', '/login', '/register', '/account'],
  'blog-app': ['/', '/posts/selamat-datang-di-quoravel-blog', '/login', '/admin', '/admin/posts/new', '/admin/posts/1/edit'],
  'lms-app': ['/', '/courses/membangun-aplikasi-quoravel', '/login', '/instructor/courses'],
  'default-app': ['/', '/login'],
  'ecommerce-app': ['/', '/products/1', '/cart', '/orders', '/admin/orders', '/login'],
  'frontend-app': ['/'],
  'saas-app': ['/', '/login', '/dashboard', '/teams/1', '/billing'],
  'telwincss-app': ['/'],
};

for (const [index, starter] of uiStarters.entries()) {
  test(starter + ': seluruh route UI diperiksa pada tiga viewport, keyboard, screenshot, dan axe', async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await withStarterServer(starter, 3310 + index, async () => {
      let authenticated = false;
      for (const route of visualRoutes[starter] ?? ['/']) {
        const requiresLogin =
          route.startsWith('/admin') ||
          route.startsWith('/instructor') ||
          route === '/orders' ||
          (starter === 'admin-app' && route === '/') ||
          (starter === 'auth-app' && route === '/account') ||
          (starter === 'saas-app' &&
            (route === '/dashboard' || route === '/billing' || route.startsWith('/teams/')));
        if (requiresLogin && !authenticated) {
          const baseUrl = 'http://127.0.0.1:' + (3310 + index);
          if (starter === 'auth-app') {
            await page.goto(baseUrl + '/register');
            await page.locator('input[name="name"]').fill('E2E User');
            await page.locator('input[name="email"]').fill('e2e-user@quoravel.dev');
            await page.locator('input[name="password"]').fill('password123');
            await page.locator('button[type="submit"]').click();
            await expect(page).not.toHaveURL(/register/);
          } else {
            await page.goto(baseUrl + '/login');
            const email = starter === 'saas-app' ? 'owner@quoravel.dev' : 'admin@quoravel.dev';
            await page.locator('input[name="email"]').fill(email);
            await page.locator('input[name="password"]').fill('password');
            await page.locator('button[type="submit"]').click();
            await expect(page).not.toHaveURL(/login/);
          }
          authenticated = true;
        }
        const response = await page.goto('http://127.0.0.1:' + (3310 + index) + route);
        expect(response, starter + ' ' + route + ': response tersedia').not.toBeNull();
        expect(response!.status(), starter + ' ' + route + ': tidak boleh server error').toBeLessThan(500);
        if (requiresLogin) {
          await expect(page, starter + ' ' + route + ': route terlindungi tidak boleh kembali ke login')
            .not.toHaveURL(/\/login(?:[?#]|$)/);
        }
        await expect(page.locator('body'), starter + ' ' + route + ': body tersedia').not.toBeEmpty();

        const routeSlug = route.replace(/[^a-z0-9]+/gi, '-') || 'home';
        const screenshotDirectory = join(testInfo.outputDir, 'visual-review', starter);
        await mkdir(screenshotDirectory, { recursive: true });

        for (const viewport of [
          { name: 'mobile', width: 390, height: 844 },
          { name: 'tablet', width: 768, height: 1024 },
          { name: 'desktop', width: 1440, height: 900 },
        ]) {
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          const overflowReport = await page.evaluate(() => ({
            pageWidth: document.documentElement.scrollWidth,
            viewportWidth: window.innerWidth,
            elements: [...document.querySelectorAll('body *')]
              .filter((element) => {
                const rect = element.getBoundingClientRect();
                return rect.right > window.innerWidth + 1 && rect.width > 0;
              })
              .slice(0, 12)
              .map((element) => ({
                tag: element.tagName.toLowerCase(),
                className: typeof element.className === 'string' ? element.className : '',
                right: Math.round(element.getBoundingClientRect().right),
                width: Math.round(element.getBoundingClientRect().width),
              })),
          }));
          const hasHorizontalOverflow = overflowReport.pageWidth > overflowReport.viewportWidth;
          expect(
            hasHorizontalOverflow,
            starter + ' ' + route + ': tidak boleh overflow horizontal pada ' + viewport.name +
              '; detail=' + JSON.stringify(overflowReport),
          ).toBe(false);
          await page.screenshot({
            path: join(screenshotDirectory, routeSlug + '-' + viewport.name + '.png'),
            fullPage: true,
            animations: 'disabled',
          });
        }

        await page.setViewportSize({ width: 390, height: 844 });
        const focusable = page.locator('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])').first();
        if (await focusable.count()) {
          await page.keyboard.press('Tab');
          await expect(page.locator(':focus'), starter + ' ' + route + ': fokus keyboard terlihat').toBeVisible();
        }

        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const serious = axe.violations.filter(
          (violation) => violation.impact === 'serious' || violation.impact === 'critical',
        );
        expect(
          serious.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) })),
          starter + ' ' + route + ': axe serious/critical',
        ).toEqual([]);
      }
    });
  });
}

test('api-app dan backend-app: health serta endpoint data tersedia setelah migrasi', async () => {
  test.setTimeout(90_000);
  for (const [index, starter] of ['api-app', 'backend-app'].entries()) {
    const port = 3320 + index;
    await withStarterServer(starter, port, async () => {
      const healthPath = starter === 'backend-app' ? '/api/health' : '/_quoravel/health';
      const health = await fetch(`http://127.0.0.1:${port}${healthPath}`);
      const posts = await fetch(`http://127.0.0.1:${port}/api/posts`);
      expect(health.status, starter).toBe(200);
      expect(posts.status, starter).toBe(200);
    });
  }
});
