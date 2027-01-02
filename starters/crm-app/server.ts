import './bootstrap';

import { join } from 'node:path';

import { Application, getApplicationEnvironment } from '@quoravel/core';
import { HttpKernel, Router, installGracefulShutdown, serve, staticFiles } from '@quoravel/http';
import { Connection } from '@quoravel/orm';
import { TOKEN } from '@quoravel/contracts';
import {
  DatabaseSessionStore,
  MemorySessionStore,
  SessionManager,
  bodyLimit,
  csrfMiddleware,
  securityHeaders,
  sessionMiddleware,
} from '@quoravel/security';

import { appConfig, databaseConfig, securityConfig, validateSecurityConfig } from './config';
import { csrf } from './app/Support/app';
import { registerWebRoutes } from './routes/web';

const environment = getApplicationEnvironment();
const isProduction = environment === 'production';

validateSecurityConfig();

const app = new Application(process.cwd());
app.loadEnvironment();
app.config.merge({ app: appConfig, database: databaseConfig(), security: securityConfig });

const db = await Connection.open(databaseConfig());
app.instance(TOKEN.Database, db);

const requiredTables =
  securityConfig.sessionDriver === 'database'
    ? ['users', 'teams', 'team_members', 'companies', 'contacts', 'deals', 'deal_stage_history', 'activities', 'sessions']
    : ['users', 'teams', 'team_members', 'companies', 'contacts', 'deals', 'deal_stage_history', 'activities'];

try {
  for (const table of requiredTables) {
    await db.table(table).limit(1).get();
  }
} catch (error) {
  console.error('\n✘ Pemeriksaan database gagal.');
  console.error('Pastikan seluruh migrasi sudah dijalankan: npx quora migrate\n');
  await db.close();
  throw error;
}

app.boot();

const sessionStore =
  securityConfig.sessionDriver === 'database'
    ? new DatabaseSessionStore(db)
    : new MemorySessionStore();

const sessionManager = new SessionManager(sessionStore, {
  secure: securityConfig.secureCookies,
  lifetimeSeconds: securityConfig.sessionLifetimeSeconds,
});

const router = new Router();
registerWebRoutes(router, app);

const assetsDir = process.env.QUORAVEL_ASSETS_DIR ?? join(process.cwd(), 'dist', 'client');

const kernel = new HttpKernel({
  router,
  container: app,
  env: environment,
  logger: app.logger,
  health: { enabled: true, name: appConfig.name, version: '0.2.0-beta.3' },
  globalMiddleware: [
    securityHeaders({ dev: !isProduction, hsts: isProduction }),
    staticFiles([
      { prefix: '/assets', directory: assetsDir },
      { prefix: '/assets', directory: join(process.cwd(), 'resources', 'styles') },
    ]),
    bodyLimit(),
    sessionMiddleware(sessionManager),
    csrfMiddleware(csrf),
  ],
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
