import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * E2E web server: migrates the starter database, then boots the built server.
 * Requires `pnpm build` first.
 */
const root = process.cwd();
const appDir = join(root, 'starters', 'default-app');
const cli = join(root, 'packages', 'cli', 'dist', 'bin.js');

const migrate = spawnSync(process.execPath, [cli, 'migrate'], { cwd: appDir, stdio: 'inherit' });
if (migrate.status !== 0) process.exit(migrate.status ?? 1);

process.chdir(appDir);
process.env.APP_ENV = process.env.APP_ENV ?? 'development';
process.env.PORT = process.env.E2E_PORT ?? '3100';

await import(pathToFileURL(join(appDir, 'dist', 'server', 'server.js')).href);
