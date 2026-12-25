import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const keys = ['APP_NAME', 'APP_ENV', 'APP_URL'] as const;
const originalValues = new Map<string, string | undefined>();
const originalCwd = process.cwd();

afterEach(async () => {
  process.chdir(originalCwd);
  for (const key of keys) {
    const value = originalValues.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  originalValues.clear();
  vi.resetModules();
});

describe('starter environment loading', () => {
  it('loads .env before app config snapshots environment values', async () => {
    for (const key of keys) originalValues.set(key, process.env[key]);
    const directory = await mkdtemp(join(tmpdir(), 'quoravel-env-'));
    try {
      await writeFile(join(directory, '.env'), 'APP_NAME=Loaded From Env\nAPP_ENV=test\nAPP_URL=https://example.test\n');
      process.chdir(directory);
      for (const key of keys) delete process.env[key];
      vi.resetModules();

      const { appConfig } = await import('../starters/backend-app/config/app.js');
      expect(appConfig.name).toBe('Loaded From Env');
      expect(appConfig.url).toBe('https://example.test');
      expect(appConfig.env).toBe('test');
    } finally {
      process.chdir(originalCwd);
      await rm(directory, { recursive: true, force: true });
    }
  });
  it.each(['admin-app', 'auth-app', 'blog-app', 'ecommerce-app', 'saas-app', 'api-app', 'frontend-app', 'backend-app'])(
    '%s loads its bootstrap before importing server configuration',
    async (starter) => {
      const { readFile } = await import('node:fs/promises');
      const server = await readFile(new URL(`../starters/${starter}/server.ts`, import.meta.url), 'utf8');
      expect(server.startsWith("import './bootstrap';")).toBe(true);
      const bootstrap = await readFile(new URL(`../starters/${starter}/bootstrap.ts`, import.meta.url), 'utf8');
      expect(bootstrap).toContain('loadEnvironment(process.cwd())');
    },
  );
});
