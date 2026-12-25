import { join } from 'node:path';
import { getApplicationEnvironment, loadEnvironment } from '@quoravel/core';
import type { DatabaseConfig } from '@quoravel/orm';

loadEnvironment(process.cwd());

export const appConfig = {
  name: process.env.APP_NAME ?? 'Quoravel API',
  url: process.env.APP_URL ?? 'http://localhost:3000',
  env: getApplicationEnvironment(),
};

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
