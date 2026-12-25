import './bootstrap';

import { Application, getApplicationEnvironment } from '@quoravel/core';
import { HttpKernel, Router, installGracefulShutdown, serve } from '@quoravel/http';
import { Connection } from '@quoravel/orm';
import { TOKEN } from '@quoravel/contracts';
import { bodyLimit, securityHeaders } from '@quoravel/security';

import { appConfig, databaseConfig } from './config';
import { AppServiceProvider } from './app/Providers/AppServiceProvider';
import { registerApiRoutes } from './routes/api';

const environment = getApplicationEnvironment();

const app = new Application(process.cwd());
app.loadEnvironment();
app.config.merge({ app: appConfig, database: databaseConfig() });

const db = await Connection.open(databaseConfig());
app.instance(TOKEN.Database, db);

try {
  await db.table('posts').limit(1).get();
  await db.table('api_tokens').limit(1).get();
} catch (error) {
  console.error('\n✘ Pemeriksaan database gagal.');
  console.error('Jalankan migrasi terlebih dahulu: npx quora migrate\n');
  await db.close();
  throw error;
}

app.registerProvider(AppServiceProvider).boot();

const router = new Router();
registerApiRoutes(router, app);

const kernel = new HttpKernel({
  router,
  container: app,
  env: environment,
  logger: app.logger,
  health: { enabled: true, name: appConfig.name, version: '0.2.0-beta.3' },
  globalMiddleware: [
    securityHeaders({ dev: environment !== 'production', hsts: environment === 'production' }),
    bodyLimit(),
  ],
});

const running = serve(kernel, {
  port: Number(process.env.PORT ?? 3000),
  onListening: (url) => {
    console.log(`\n  ${appConfig.name} berjalan di ${url}\n`);
    if (environment !== 'production') console.log('  Demo bearer token (development/test only): demo-token\n');
  },
});

installGracefulShutdown(running.server, {
  onShutdown: async () => {
    await db.close();
  },
});
