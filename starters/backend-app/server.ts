import { Application, getApplicationEnvironment } from '@quoravel/core';
import { HttpKernel, Router, installGracefulShutdown, serve } from '@quoravel/http';
import { Connection } from '@quoravel/orm';
import { TOKEN } from '@quoravel/contracts';

import { appConfig } from './config/app';
import { databaseConfig } from './config/database';
import { AppServiceProvider } from './app/Providers/AppServiceProvider';
import { registerWebRoutes } from './routes/web';

const environment = getApplicationEnvironment();

const app = new Application(process.cwd());
app.loadEnvironment();
app.config.merge({ app: appConfig, database: databaseConfig() });

const db = await Connection.open(databaseConfig());
app.instance(TOKEN.Database, db);

try {
  await db.table('posts').limit(1).get();
} catch (error) {
  console.error('\n✘ Tabel "posts" belum tersedia.');
  console.error('Jalankan migrasi terlebih dahulu: npx quora migrate\n');
  await db.close();
  throw error;
}

app.registerProvider(AppServiceProvider).boot();

const router = new Router();
registerWebRoutes(router, app);

const kernel = new HttpKernel({
  router,
  container: app,
  env: environment,
  logger: app.logger,
  health: { enabled: true, name: appConfig.name, version: '0.2.0-beta.3' },
});

const running = serve(kernel, {
  port: Number(process.env.PORT ?? 3000),
  onListening: (url) => {
    console.log(`\n  ${appConfig.name} berjalan di ${url}\n`);
  },
});

installGracefulShutdown(running.server, {
  onShutdown: async () => {
    await db.close();
  },
});
