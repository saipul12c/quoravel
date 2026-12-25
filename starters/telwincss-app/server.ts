import { join } from 'node:path';

import { Application, getApplicationEnvironment, loadEnvironment } from '@quoravel/core';
import { HttpKernel, Router, installGracefulShutdown, serve, staticFiles } from '@quoravel/http';

import { tailwindStylesheet } from './app/Support/telwin';
import { registerWebRoutes } from './routes/web';

loadEnvironment(process.cwd());

const environment = getApplicationEnvironment();

const app = new Application(process.cwd());
app.loadEnvironment();
app.boot();

const router = new Router();
registerWebRoutes(router);

// Tailwind CSS dilayani dari paket yang terpasang (versi dipin di konfigurasi starter).
router.get('/assets/tailwind.css', async () => {
  const css = await tailwindStylesheet();
  return new Response(css, {
    headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-cache' },
  });
});

const kernel = new HttpKernel({
  router,
  container: app,
  env: environment,
  logger: app.logger,
  health: { enabled: true, name: 'Quoravel Tailwind', version: '0.2.0-beta.3' },
  globalMiddleware: [
    staticFiles([{ prefix: '/assets', directory: join(process.cwd(), 'resources', 'styles') }]),
  ],
});

const running = serve(kernel, {
  port: Number(process.env.PORT ?? 3000),
  onListening: (url) => {
    console.log(`\n  Quoravel Tailwind berjalan di ${url}\n`);
  },
});

installGracefulShutdown(running.server);
