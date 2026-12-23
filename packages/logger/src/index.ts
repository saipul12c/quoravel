import type { LoggerContract, LogLevel } from '@quoravel/contracts';
import { redact } from '@quoravel/core';

/**
 * @quoravel/logger
 *
 * Structured logger with channels, child contexts, secret redaction and
 * pluggable sinks (console, JSON lines, custom collectors).
 */

export { redact } from '@quoravel/core';
export type { LoggerContract, LogLevel } from '@quoravel/contracts';

export interface LogRecord {
  level: LogLevel;
  message: string;
  context: Record<string, unknown>;
  channel: string;
  time: Date;
}

export type LogSink = (record: LogRecord) => void;

export interface LoggerOptions {
  level?: LogLevel;
  channel?: string;
  context?: Record<string, unknown>;
  sink?: LogSink;
  time?: () => Date;
}

const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function cloneLogContext(value: unknown, seen = new WeakMap<object, unknown>()): unknown {
  if (value === null || typeof value !== 'object') return value;
  const cached = seen.get(value);
  if (cached !== undefined) return cached;
  if (value instanceof Date) return new Date(value);
  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    seen.set(value, copy);
    for (const item of value) copy.push(cloneLogContext(item, seen));
    return copy;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  const copy: Record<string, unknown> = {};
  seen.set(value, copy);
  for (const [key, item] of Object.entries(value)) copy[key] = cloneLogContext(item, seen);
  return copy;
}

function formatValue(value: unknown): string {
  if (typeof value === 'string') return value.includes(' ') ? JSON.stringify(value) : value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** Human-readable line for development. */
export function formatPretty(record: LogRecord): string {
  const time = record.time.toISOString().slice(11, 19);
  const fields = Object.entries(record.context)
    .map(([key, value]) => `${key}=${formatValue(value)}`)
    .join(' ');
  return `[${time}] ${record.level.toUpperCase().padEnd(5)} ${record.channel} ${record.message}${fields ? ` ${fields}` : ''}`;
}

/** One JSON object per line for production. */
export function formatJson(record: LogRecord): string {
  return JSON.stringify({
    level: record.level,
    time: record.time.toISOString(),
    channel: record.channel,
    msg: record.message,
    ...record.context,
  });
}

/** Writes to `console` (`error`/`warn` go to stderr). */
export const consoleSink: LogSink = (record) => {
  const line = formatPretty(record);
  if (record.level === 'error' || record.level === 'warn') console.error(line);
  else console.log(line);
};

/** Creates a sink that writes JSON lines through `write`. */
export function jsonSink(write: (line: string) => void = console.log): LogSink {
  return (record) => write(formatJson(record));
}

/** Collects records in memory (useful in tests). */
export function memorySink(): LogSink & { records: LogRecord[] } {
  const records: LogRecord[] = [];
  const sink = ((record: LogRecord) => {
    records.push(record);
  }) as LogSink & { records: LogRecord[] };
  sink.records = records;
  return sink;
}

export class Logger implements LoggerContract {
  private readonly level: LogLevel;
  private readonly channelName: string;
  private readonly bindings: Record<string, unknown>;
  private readonly sink: LogSink;
  private readonly clock: () => Date;

  constructor(options: LoggerOptions = {}) {
    this.level = options.level ?? 'info';
    this.channelName = options.channel ?? 'app';
    this.bindings = cloneLogContext(options.context ?? {}) as Record<string, unknown>;
    this.sink = options.sink ?? consoleSink;
    this.clock = options.time ?? (() => new Date());
  }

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

  child(bindings: Record<string, unknown>): Logger {
    return new Logger({
      level: this.level,
      channel: this.channelName,
      context: { ...this.bindings, ...bindings },
      sink: this.sink,
      time: this.clock,
    });
  }

  private write(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[this.level]) return;

    this.sink({
      level,
      message,
      channel: this.channelName,
      context: redact({ ...this.bindings, ...context }) as Record<string, unknown>,
      time: this.clock(),
    });
  }
}

export function createLogger(options: LoggerOptions = {}): Logger {
  return new Logger(options);
}

/** Manages named logger channels sharing default options. */
export class LoggerManager {
  private readonly channels = new Map<string, Logger>();
  private defaultChannel = 'app';

  constructor(private readonly defaults: LoggerOptions = {}) {}

  channel(name: string, options: LoggerOptions = {}): Logger {
    const existing = this.channels.get(name);
    if (existing) return existing;

    const logger = createLogger({ ...this.defaults, ...options, channel: name });
    this.channels.set(name, logger);
    return logger;
  }

  setDefaultChannel(name: string): this {
    this.defaultChannel = name;
    return this;
  }

  getDefault(): Logger {
    return this.channel(this.defaultChannel);
  }

  debug(message: string, context?: Record<string, unknown>): void {
    this.getDefault().debug(message, context);
  }

  info(message: string, context?: Record<string, unknown>): void {
    this.getDefault().info(message, context);
  }

  warn(message: string, context?: Record<string, unknown>): void {
    this.getDefault().warn(message, context);
  }

  error(message: string, context?: Record<string, unknown>): void {
    this.getDefault().error(message, context);
  }
}
