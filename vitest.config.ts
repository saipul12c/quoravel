import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const pkg = (name: string) => fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@quoravel/manifest': pkg('manifest'),
      '@quoravel/manifest/node': fileURLToPath(new URL('./packages/manifest/src/filesystem.ts', import.meta.url)),
      '@quoravel/contracts': pkg('contracts'),
      '@quoravel/core': pkg('core'),
      '@quoravel/kernel': pkg('kernel'),
      '@quoravel/container': pkg('container'),
      '@quoravel/config': pkg('config'),
      '@quoravel/events': pkg('events'),
      '@quoravel/hooks': pkg('hooks'),
      '@quoravel/http': pkg('http'),
      '@quoravel/router': pkg('router'),
      '@quoravel/middleware': pkg('middleware'),
      '@quoravel/api': pkg('api'),
      '@quoravel/database': pkg('database'),
      '@quoravel/orm': pkg('orm'),
      '@quoravel/auth': pkg('auth'),
      '@quoravel/authorization': pkg('authorization'),
      '@quoravel/validation': pkg('validation'),
      '@quoravel/ui': pkg('ui'),
      '@quoravel/forms': pkg('forms'),
      '@quoravel/client': pkg('client'),
      '@quoravel/state': pkg('state'),
      '@quoravel/router-client': pkg('router-client'),
      '@quoravel/cli': pkg('cli'),
      '@quoravel/testing': pkg('testing'),
      '@quoravel/logger': pkg('logger'),
      '@quoravel/cache': pkg('cache'),
      '@quoravel/queue': pkg('queue'),
      '@quoravel/realtime': pkg('realtime'),
      '@quoravel/bridge': pkg('bridge'),
      '@quoravel/bridge/server': fileURLToPath(new URL('./packages/bridge/src/server-entry.ts', import.meta.url)),
      '@quoravel/security': pkg('security'),
    },
  },
  test: {
    environment: 'node',
    include: ['packages/*/src/**/*.test.ts', 'packages/*/test/**/*.test.ts', 'tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/types.ts'],
      reporter: ['text', 'html'],
      thresholds: {
        lines: 80,
        statements: 80,
      },
    },
  },
});
