import { join } from 'node:path';
import type { DatabaseConfig } from '@quoravel/orm';

export function databaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  if ((env.DB_CONNECTION ?? 'sqlite') === 'postgres') {
    return {
      driver: 'postgres',
      url: env.DB_URL ?? 'postgres://quoravel:quoravel@localhost:5432/quoravel',
    };
  }
  return {
    driver: 'sqlite',
    database: env.DB_DATABASE ?? join(process.cwd(), 'database', 'database.sqlite'),
  };
}
