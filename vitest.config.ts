import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const pkg = (name: string) => fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@quoravel/contracts': pkg('contracts'),
      '@quoravel/core': pkg('core'),
      '@quoravel/http': pkg('http'),
      '@quoravel/ui': pkg('ui'),
      '@quoravel/bridge': pkg('bridge'),
      '@quoravel/bridge/server': fileURLToPath(new URL('./packages/bridge/src/server-entry.ts', import.meta.url)),
      '@quoravel/orm': pkg('orm'),
      '@quoravel/security': pkg('security'),
      '@quoravel/cli': pkg('cli'),
    },
  },
  test: {
    environment: 'node',
    include: ['packages/*/src/**/*.test.ts', 'packages/*/test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/index.ts', '**/types.ts'],
      reporter: ['text', 'html'],
      thresholds: {
        lines: 75,
        statements: 75,
      },
    },
  },
});
