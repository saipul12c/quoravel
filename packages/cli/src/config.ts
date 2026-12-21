import { join } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { transform } from 'esbuild';
import { loadEnvironment } from '@quoravel/core';
import type { DatabaseConfig } from '@quoravel/orm';
import { pathExists } from './fs-utils.js';

export interface QuoravelConfig {
  /** Server entry, default `server.ts`. */
  server?: string;
  /** Client entry file(s) for the browser bundle. */
  client?: string | string[];
  port?: number;
  /** Direct database configuration; otherwise read from env. */
  database?: DatabaseConfig;
  /** Migration directory, default `database/migrations`. */
  migrations?: string;
  ssr?: boolean;
}

const CONFIG_FILES = ['quoravel.config.ts', 'quoravel.config.mjs', 'quoravel.config.js'];

/**
 * Loads `quoravel.config.ts` from the app root. `.env` dibaca lebih dulu agar
 * `process.env` yang dipakai config sudah terisi. TypeScript ditranspile
 * dengan esbuild menjadi modul `.quoravel` sementara sebelum di-import.
 */
export async function loadConfig(cwd: string): Promise<QuoravelConfig> {
  // process.env yang sudah ada menang atas isi .env.
  loadEnvironment(cwd);

  for (const file of CONFIG_FILES) {
    const path = join(cwd, file);
    if (!(await pathExists(path))) continue;

    let importPath = path;
    if (file.endsWith('.ts')) {
      const source = await import('node:fs/promises').then((fs) => fs.readFile(path, 'utf8'));
      const { code } = await transform(source, { loader: 'ts', format: 'esm', target: 'node20' });
      const cacheDir = join(cwd, '.quoravel');
      await mkdir(cacheDir, { recursive: true });
      importPath = join(cacheDir, `config-${Date.now()}.mjs`);
      await writeFile(importPath, code, 'utf8');
    }

    const module = (await import(`${pathToFileURL(importPath).href}?t=${Date.now()}`)) as {
      default?: QuoravelConfig;
    } & QuoravelConfig;
    return module.default ?? module;
  }

  return {};
}

/** Resolves the database config from the app config or environment. */
export function resolveDatabaseConfig(
  config: QuoravelConfig,
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): DatabaseConfig {
  if (config.database) return config.database;

  const driver = env.DB_CONNECTION ?? 'sqlite';
  if (driver === 'postgres') {
    const url = env.DB_URL;
    if (!url) throw new Error('DB_URL wajib diisi saat DB_CONNECTION=postgres.');
    return { driver: 'postgres', url };
  }

  return { driver: 'sqlite', database: env.DB_DATABASE ?? join(cwd, 'database', 'database.sqlite') };
}

export function packageRoot(): string {
  return fileURLToPath(new URL('..', import.meta.url));
}
