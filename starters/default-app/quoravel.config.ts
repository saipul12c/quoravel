import type { QuoravelConfig } from '@quoravel/cli';

const database =
  process.env.DB_CONNECTION === 'postgres'
    ? (() => {
        const url = process.env.DB_URL?.trim();
        if (!url) throw new Error('DB_URL wajib diisi saat DB_CONNECTION=postgres.');
        return { driver: 'postgres' as const, url };
      })()
    : {
        driver: 'sqlite' as const,
        database: process.env.DB_DATABASE ?? 'database/database.sqlite',
      };

const config: QuoravelConfig = {
  server: 'server.ts',
  client: 'client.ts',
  port: Number(process.env.PORT ?? 3000),
  migrations: 'database/migrations',
  // Keep the CLI migration config consistent with config/database.ts.
  database,
};

export default config;
