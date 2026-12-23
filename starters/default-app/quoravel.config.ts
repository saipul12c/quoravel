import type { QuoravelConfig } from '@quoravel/cli';
import { databaseConfig } from './config/database';

const config: QuoravelConfig = {
  server: 'server.ts',
  client: 'client.ts',
  port: Number(process.env.PORT ?? 3000),
  migrations: 'database/migrations',
  // Keep CLI migrations and the running server on the exact same DB config.
  database: databaseConfig(),
};

export default config;
