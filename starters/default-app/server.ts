import './bootstrap';

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Application } from '@quoravel/core';

import {
  HttpKernel,
  Router,
  installGracefulShutdown,
  serve,
} from '@quoravel/http';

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
import {
  securityConfig,
  validateSecurityConfig,
} from './config/security';

import { AppServiceProvider } from './app/Providers/AppServiceProvider';
import { registerWebRoutes } from './routes/web';
import { csrf } from './app/Support/csrf';
import { staticFiles } from './app/Http/Middleware/staticFiles';
import { setAssetManifest } from './app/Support/assets';

// ==================================================
// ENVIRONMENT
// ==================================================

const environment =
  (process.env.APP_ENV ?? 'development') as
    | 'development'
    | 'test'
    | 'production';

const isProduction = environment === 'production';

// ==================================================
// SECURITY VALIDATION
// ==================================================

validateSecurityConfig();

// ==================================================
// APPLICATION
// ==================================================

const app = new Application(process.cwd());

app.loadEnvironment();

const packageManifest = JSON.parse(
  await readFile(join(process.cwd(), 'package.json'), 'utf8'),
) as { version?: string };

app.config.merge({
  app: appConfig,
  database: databaseConfig(),
  security: securityConfig,
});

// ==================================================
// DATABASE
// ==================================================

const db = await Connection.open(databaseConfig());

app.instance(TOKEN.Database, db);

const requiredTables =
  securityConfig.sessionDriver === 'database'
    ? ['users', 'todos', 'sessions']
    : ['users', 'todos'];

try {
  for (const table of requiredTables) {
    await db.table(table).limit(1).get();
  }
} catch (error) {
  console.error(
    '\n✘ Pemeriksaan database gagal.',
  );

  console.error(
    'Pastikan seluruh migrasi sudah dijalankan:',
  );

  console.error('npx quora migrate\n');

  await db.close();

  throw error;
}

// ==================================================
// APPLICATION PROVIDERS
// ==================================================

app.registerProvider(AppServiceProvider);

app.boot();

// ==================================================
// SESSION
// ==================================================

const sessionStore =
  securityConfig.sessionDriver === 'database'
    ? new DatabaseSessionStore(db)
    : new MemorySessionStore();

const sessionManager = new SessionManager(
  sessionStore,
  {
    secure: securityConfig.secureCookies,
    lifetimeSeconds:
      securityConfig.sessionLifetimeSeconds,
  },
);

// ==================================================
// ROUTES
// ==================================================

const router = new Router();

registerWebRoutes(router, app);

// ==================================================
// STATIC ASSETS
// ==================================================

const assetsDir =
  process.env.QUORAVEL_ASSETS_DIR ??
  join(process.cwd(), 'dist', 'client');

try {
  const manifestContent = await readFile(
    join(assetsDir, 'manifest.json'),
    'utf8',
  );

  const manifest = JSON.parse(
    manifestContent,
  ) as Record<string, string>;

  setAssetManifest(manifest);
} catch (error) {
  const code = (error as NodeJS.ErrnoException).code;

  if (code !== 'ENOENT') {
    console.error(
      'Gagal membaca asset manifest:',
      error,
    );

    await db.close();

    throw error;
  }
}

// ==================================================
// HTTP KERNEL
// ==================================================

const kernel = new HttpKernel({
  router,

  container: app,

  env: environment,

  logger: app.logger,

  health: {
    enabled: true,
    name: appConfig.name,
    version: packageManifest.version ?? 'unknown',
  },

  globalMiddleware: [
    securityHeaders({
      dev: !isProduction,
      hsts: isProduction,
    }),

    staticFiles([
      {
        prefix: '/assets',
        directory: assetsDir,
      },
      {
        prefix: '/assets',
        directory: join(
          process.cwd(),
          'resources',
          'styles',
        ),
      },
      {
        prefix: '/assets',
        directory: join(
          process.cwd(),
          'public',
        ),
      },
    ]),

    bodyLimit(),

    sessionMiddleware(sessionManager),

    csrfMiddleware(csrf),
  ],
});

// ==================================================
// SERVER
// ==================================================

const running = serve(kernel, {
  port: Number(process.env.PORT ?? 3000),

  onListening: (url) => {
    console.log(
      `\n  ${appConfig.name} berjalan di ${url}\n`,
    );
  },
});

// ==================================================
// GRACEFUL SHUTDOWN
// ==================================================

installGracefulShutdown(
  running.server,
  {
    onShutdown: async () => {
      await db.close();
    },
  },
);
