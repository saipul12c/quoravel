import type { QuoravelConfig } from '@quoravel/cli';

const config: QuoravelConfig = {
  server: 'server.ts',
  client: 'client.ts',
  port: Number(process.env.PORT ?? 3000),
  migrations: 'database/migrations',
  database:
    process.env.DB_CONNECTION === 'postgres'
      ? { driver: 'postgres', url: process.env.DB_URL ?? '' }
      : { driver: 'sqlite', database: process.env.DB_DATABASE ?? 'database/database.sqlite' },
};

export default config;
