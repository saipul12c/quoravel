import { join } from 'node:path';
import { getApplicationEnvironment, loadEnvironment } from '@quoravel/core';
import type { DatabaseConfig } from '@quoravel/orm';
import { Encrypter } from '@quoravel/security';

loadEnvironment(process.cwd());

const environment = getApplicationEnvironment();

export const appConfig = {
  name: process.env.APP_NAME ?? 'Quoravel Academy',
  url: process.env.APP_URL ?? 'http://localhost:3000',
  env: environment,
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

type SessionDriver = 'memory' | 'database';

function getSessionDriver(): SessionDriver {
  const configured = process.env.SESSION_DRIVER?.trim();

  if (configured) {
    if (configured !== 'memory' && configured !== 'database') {
      throw new Error(`SESSION_DRIVER tidak valid: "${configured}". Gunakan "memory" atau "database".`);
    }
    if (environment === 'production' && configured === 'memory') {
      throw new Error('SESSION_DRIVER=memory tidak diizinkan di production. Gunakan SESSION_DRIVER=database.');
    }
    return configured;
  }

  return environment === 'production' ? 'database' : 'memory';
}

function getSessionLifetime(): number {
  const value = Number(process.env.SESSION_LIFETIME ?? 7200);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error('SESSION_LIFETIME harus berupa bilangan bulat positif.');
  }
  return value;
}

export const securityConfig = {
  sessionDriver: getSessionDriver(),
  sessionLifetimeSeconds: getSessionLifetime(),
  secureCookies: environment === 'production',
  trustedProxies: (process.env.TRUSTED_PROXIES ?? '')
    .split(',')
    .map((proxy) => proxy.trim())
    .filter((proxy) => proxy.length > 0),
};

export function validateSecurityConfig(): void {
  const appKey = process.env.APP_KEY?.trim();

  if (environment === 'production' && !appKey) {
    throw new Error('APP_KEY wajib diisi ketika APP_ENV=production.');
  }

  if (appKey) {
    const previousKeys = (process.env.APP_PREVIOUS_KEYS ?? '')
      .split(',')
      .map((key) => key.trim())
      .filter(Boolean);
    new Encrypter(appKey, previousKeys);
  }

  if (environment === 'production' && !securityConfig.secureCookies) {
    throw new Error('Cookie Secure wajib aktif di production.');
  }
}
