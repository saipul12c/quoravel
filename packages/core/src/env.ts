import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type ApplicationEnvironment = 'development' | 'test' | 'production';

/**
 * Resolves the runtime environment and fails closed when production Node.js
 * is paired with an explicitly non-production APP_ENV.
 */
export function getApplicationEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): ApplicationEnvironment {
  const configured = env.APP_ENV?.trim();
  if (env.NODE_ENV === 'production' && configured && configured !== 'production') {
    throw new Error('NODE_ENV=production membutuhkan APP_ENV=production.');
  }

  const value = configured ?? (
    env.NODE_ENV === 'production'
      ? 'production'
      : env.NODE_ENV === 'test'
        ? 'test'
        : 'development'
  );
  if (value !== 'development' && value !== 'test' && value !== 'production') {
    throw new Error(`APP_ENV tidak didukung: "${value}".`);
  }
  return value;
}

/** Parses the contents of a `.env` file (dotenv-compatible subset). */
export function parseEnv(content: string): Record<string, string> {
  const result: Record<string, string> = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) continue;

    const withoutExport = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eq = withoutExport.indexOf('=');
    if (eq <= 0) continue;

    const key = withoutExport.slice(0, eq).trim();
    let value = withoutExport.slice(eq + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      const quote = value[0]!;
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, '\r')
          .replace(/\\t/g, '\t')
          .replace(/\\"/g, '"');
      }
    } else {
      // strip inline comment: ` #...`
      const comment = value.search(/\s#/);
      if (comment >= 0) value = value.slice(0, comment).trim();
    }

    result[key] = value;
  }

  return result;
}

/**
 * Loads `<basePath>/<file>` into `process.env` without overriding variables
 * that already exist (process env has higher precedence).
 */
export function loadEnvironment(basePath: string, file = '.env'): Record<string, string> {
  const path = join(basePath, file);
  if (!existsSync(path)) return {};

  const parsed = parseEnv(readFileSync(path, 'utf8'));
  for (const [key, value] of Object.entries(parsed)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return parsed;
}

/** Reads an environment variable as a boolean (`true`, `1`, `yes`). */
export function envBool(name: string, fallback = false): boolean {
  const value = process.env[name];
  if (value === undefined) return fallback;
  return ['true', '1', 'yes', 'on'].includes(value.toLowerCase());
}

/** Reads an environment variable as an integer. */
export function envInt(name: string, fallback = 0): number {
  const value = process.env[name];
  if (value === undefined) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}
