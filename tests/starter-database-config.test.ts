import { describe, expect, it } from 'vitest';
import { databaseConfig } from '../starters/default-app/config/database.js';

describe('starter database configuration', () => {
  it('uses SQLite by default', () => {
    expect(databaseConfig({} as NodeJS.ProcessEnv)).toMatchObject({
      driver: 'sqlite',
      database: expect.stringContaining('database.sqlite'),
    });
  });

  it('requires an explicit URL for PostgreSQL', () => {
    expect(() => databaseConfig({ DB_CONNECTION: 'postgres' } as NodeJS.ProcessEnv))
      .toThrow(/DB_URL wajib diisi/);
  });

  it('uses the same explicit PostgreSQL URL supplied by the environment', () => {
    expect(databaseConfig({
      DB_CONNECTION: 'postgres',
      DB_URL: 'postgres://user:pass@localhost:5432/app',
    } as NodeJS.ProcessEnv)).toEqual({
      driver: 'postgres',
      url: 'postgres://user:pass@localhost:5432/app',
    });
  });
});
