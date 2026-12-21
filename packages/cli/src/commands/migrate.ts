import { basename, join } from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { transform } from 'esbuild';
import { Connection, Migrator } from '@quoravel/orm';
import type { MigrationFile, MigrationLoader } from '@quoravel/orm';
import { loadConfig, resolveDatabaseConfig } from '../config.js';

/**
 * `quora migrate` / `quora migrate:rollback`: opens the app database and runs
 * the ORM migrator. TypeScript migration files are transpiled with esbuild.
 */
export async function migrateCommand(rollback = false): Promise<number> {
  const cwd = process.cwd();
  const config = await loadConfig(cwd);
  const databaseConfig = resolveDatabaseConfig(config, cwd);
  const connection = await Connection.open(databaseConfig);

  try {
    const directory = join(cwd, config.migrations ?? 'database/migrations');
    const cacheDir = join(cwd, '.quoravel', 'migrations');
    await mkdir(cacheDir, { recursive: true });

    const loader: MigrationLoader = async (path) => {
      const stamp = Date.now();
      if (path.endsWith('.ts')) {
        const source = await readFile(path, 'utf8');
        const { code } = await transform(source, { loader: 'ts', format: 'esm', target: 'node20' });
        const temp = join(cacheDir, `${basename(path, '.ts')}-${stamp}.mjs`);
        await writeFile(temp, code, 'utf8');
        return (await import(`${pathToFileURL(temp).href}?t=${stamp}`)) as MigrationFile;
      }
      return (await import(`${pathToFileURL(path).href}?t=${stamp}`)) as MigrationFile;
    };

    const migrator = new Migrator(connection, { directory, loader });
    const ran = rollback ? await migrator.rollback() : await migrator.run();

    if (ran.length === 0) {
      console.log(rollback ? 'Tidak ada migrasi untuk dibatalkan.' : 'Tidak ada migrasi baru.');
    } else {
      for (const name of ran) console.log(`${rollback ? '↩' : '✔'} ${name}`);
    }
    return 0;
  } finally {
    await connection.close();
  }
}
