import './bootstrap';

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Application, getApplicationEnvironment } from '@quoravel/core';
import {
  HttpKernel,
  Router,
  installGracefulShutdown,
  serve,
  staticFiles,
} from '@quoravel/http';

import { appConfig } from './config/app';
import { registerWebRoutes } from './routes/web';
import { setAssetManifest } from './app/Support/assets';

const environment = getApplicationEnvironment();

const app = new Application(process.cwd());
app.loadEnvironment();
app.config.merge({ app: appConfig });
app.boot();

const router = new Router();
registerWebRoutes(router);

const assetsDir = process.env.QUORAVEL_ASSETS_DIR ?? join(process.cwd(), 'dist', 'client');

try {
  const manifest = JSON.parse(
    await readFile(join(assetsDir, 'manifest.json'), 'utf8'),
  ) as Record<string, string>;
  setAssetManifest(manifest);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const kernel = new HttpKernel({
  router,
  container: app,
  env: environment,
  logger: app.logger,
  health: { enabled: true, name: appConfig.name, version: '0.2.0-beta.3' },
  globalMiddleware: [
    staticFiles([
      { prefix: '/assets', directory: assetsDir },
      { prefix: '/assets', directory: join(process.cwd(), 'resources', 'styles') },
    ]),
  ],
});

const running = serve(kernel, {
  port: Number(process.env.PORT ?? 3000),
  onListening: (url) => {
    console.log(`\n  ${appConfig.name} berjalan di ${url}\n`);
  },
});

installGracefulShutdown(running.server);
