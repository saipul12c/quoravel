import { join } from 'node:path';

import { Application, getApplicationEnvironment } from '@quoravel/core';
import { HttpKernel, Router, installGracefulShutdown, serve, staticFiles } from '@quoravel/http';

import { telwinStylesheet } from './app/Support/telwin';
import { registerWebRoutes } from './routes/web';

const environment = getApplicationEnvironment();

const app = new Application(process.cwd());
app.loadEnvironment();
app.boot();

const router = new Router();
registerWebRoutes(router);

// Telwin CSS dilayani langsung dari paket yang terpasang (versi dikunci di telwin.config.ts).
router.get('/assets/telwin.css', async () => {
  const css = await telwinStylesheet();
  return new Response(css, {
    headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-cache' },
  });
});

const kernel = new HttpKernel({
  router,
  container: app,
  env: environment,
  logger: app.logger,
  health: { enabled: true, name: 'Quoravel Telwin', version: '0.2.0-beta.3' },
  globalMiddleware: [
    staticFiles([{ prefix: '/assets', directory: join(process.cwd(), 'resources', 'styles') }]),
  ],
});

const running = serve(kernel, {
  port: Number(process.env.PORT ?? 3000),
  onListening: (url) => {
    console.log(`\n  Quoravel Telwin berjalan di ${url}\n`);
  },
});

installGracefulShutdown(running.server);
