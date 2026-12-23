import { join } from 'node:path';
import type { DatabaseConfig } from '@quoravel/orm';

export function databaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  if ((env.DB_CONNECTION ?? 'sqlite') === 'postgres') {
    const url = env.DB_URL?.trim();
    if (!url) {
      throw new Error('DB_URL wajib diisi saat DB_CONNECTION=postgres.');
    }
    return { driver: 'postgres', url };
  }
  return {
    driver: 'sqlite',
    database: env.DB_DATABASE ?? join(process.cwd(), 'database', 'database.sqlite'),
  };
}
