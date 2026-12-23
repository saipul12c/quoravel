import type { LoggerContract, LogLevel } from '@quoravel/contracts';
import { getApplicationEnvironment } from './env.js';

const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const SECRET_KEY = /pass(word)?|secret|token|authorization|cookie|app_?key|api_?key|private_?key|connection.?string|database.?url|db_?url|session.?id|jwt|dsn/i;
const INLINE_SECRET = /\b(password|passwd|secret|token|authorization|cookie|session[_-]?id|jwt|app[_-]?key|api[_-]?key|private[_-]?key)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi;

function redactText(value: string): string {
  return value
    .replace(INLINE_SECRET, '$1$2[REDACTED]')
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/[^:/\s@]+:)[^@\s/]+@/gi, '$1[REDACTED]@')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]');
}

/** Recursively replaces secret-looking values before they reach the output. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[DEPTH_LIMIT]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactText(value);
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));

  if (typeof value === 'object') {
    if (value instanceof Error) {
      return {
        name: value.name,
        message: redactText(value.message),
        ...(value.stack ? { stack: redactText(value.stack) } : {}),
      };
    }
    const out = Object.create(null) as Record<string, unknown>;
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SECRET_KEY.test(key) ? '[REDACTED]' : redact(entry, depth + 1);
    }
    return out;
  }

  return value;
}

export interface LoggerOptions {
  level?: LogLevel;
  env?: 'development' | 'test' | 'production';
  bindings?: Record<string, unknown>;
}

function formatValue(value: unknown): string {
  if (typeof value === 'string') return value.includes(' ') ? JSON.stringify(value) : value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

class Logger implements LoggerContract {
  constructor(
    private readonly options: Required<LoggerOptions>,
  ) {}

  debug(message: string, context?: Record<string, unknown>): void {
    this.write('debug', message, context);
  }
  info(message: string, context?: Record<string, unknown>): void {
    this.write('info', message, context);
  }
  warn(message: string, context?: Record<string, unknown>): void {
    this.write('warn', message, context);
  }
  error(message: string, context?: Record<string, unknown>): void {
    this.write('error', message, context);
  }

  child(bindings: Record<string, unknown>): LoggerContract {
    return new Logger({ ...this.options, bindings: { ...this.options.bindings, ...bindings } });
  }

  private write(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[this.options.level]) return;

    const merged = { ...this.options.bindings, ...context };
    const safe = redact(merged) as Record<string, unknown>;
    const safeMessage = redactText(message);

    let line: string;
    if (this.options.env === 'production') {
      line = JSON.stringify({
        level,
        time: new Date().toISOString(),
        msg: safeMessage,
        ...safe,
      });
    } else {
      const time = new Date().toTimeString().slice(0, 8);
      const fields = Object.entries(safe)
        .map(([key, value]) => `${key}=${formatValue(value)}`)
        .join(' ');
      line = `[${time}] ${level.toUpperCase().padEnd(5)} ${safeMessage}${fields ? ` ${fields}` : ''}`;
    }

    const stream = level === 'error' || level === 'warn' ? process.stderr : process.stdout;
    stream.write(`${line}\n`);
  }
}

export function createLogger(options: LoggerOptions = {}): LoggerContract {
  return new Logger({
    level: options.level ?? 'info',
    env: options.env ?? getApplicationEnvironment(),
    bindings: options.bindings ?? {},
  });
}
