import './bootstrap';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Application } from '@quoravel/core';
import { HttpKernel, Router, installGracefulShutdown, serve } from '@quoravel/http';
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
import { appConfig } from './config/app';
import { databaseConfig } from './config/database';
import { securityConfig } from './config/security';
import { AppServiceProvider } from './app/Providers/AppServiceProvider';
import { registerWebRoutes } from './routes/web';
import { csrf } from './app/Support/csrf';
import { staticFiles } from './app/Http/Middleware/staticFiles';
import { setAssetManifest } from './app/Support/assets';

const environment = (process.env.APP_ENV ?? 'development') as 'development' | 'test' | 'production';
const isProduction = environment === 'production';

const app = new Application(process.cwd());
app.loadEnvironment();
app.config.merge({ app: appConfig, database: databaseConfig(), security: securityConfig });

// --- Database ---------------------------------------------------------------
const db = await Connection.open(databaseConfig());
app.instance(TOKEN.Database, db);

const requiredTables =
  securityConfig.sessionDriver === 'database' ? ['users', 'todos', 'sessions'] : ['users', 'todos'];
for (const table of requiredTables) {
  try {
    await db.table(table).limit(1).get();
  } catch {
    console.error(`\n✘ Tabel "${table}" belum ada. Jalankan: npx quora migrate\n`);
    await db.close();
    process.exit(1);
  }
}

// --- Application providers ---------------------------------------------------
app.registerProvider(AppServiceProvider);
app.boot();

// --- Session & routes ---------------------------------------------------------
const sessionManager = new SessionManager(
  securityConfig.sessionDriver === 'database' ? new DatabaseSessionStore(db) : new MemorySessionStore(),
  {
    secure: securityConfig.secureCookies,
    lifetimeSeconds: securityConfig.sessionLifetimeSeconds,
  },
);

const router = new Router();
registerWebRoutes(router, app);

// --- Static assets -----------------------------------------------------------
const assetsDir = process.env.QUORAVEL_ASSETS_DIR ?? join(process.cwd(), 'dist', 'client');
try {
  const manifest = JSON.parse(await readFile(join(assetsDir, 'manifest.json'), 'utf8')) as Record<string, string>;
  setAssetManifest(manifest);
} catch {
  // dev builds without a manifest fall back to /assets/<entry>.js
}

// --- HTTP kernel -------------------------------------------------------------
const kernel = new HttpKernel({
  router,
  container: app,
  env: environment,
  logger: app.logger,
  health: { enabled: true, name: appConfig.name, version: packageManifest.version ?? '0.2.0-beta.3' },
  globalMiddleware: [
    securityHeaders({ dev: !isProduction, hsts: isProduction }),
    staticFiles([
      { prefix: '/assets', directory: assetsDir },
      { prefix: '/assets', directory: join(process.cwd(), 'resources', 'styles') },
      { prefix: '/assets', directory: join(process.cwd(), 'public') },
    ]),
    bodyLimit(),
    sessionMiddleware(sessionManager),
    csrfMiddleware(csrf),
  ],
});

const running = serve(kernel, {
  port: Number(process.env.PORT ?? 3000),
  onListening: (url) => console.log(`\n  ${appConfig.name} berjalan di ${url}\n`),
});

installGracefulShutdown(running.server, {
  onShutdown: async () => {
    await db.close();
  },
});
