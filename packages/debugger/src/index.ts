/**
 * @quoravel/debugger
 *
 * Debugging utilities: named channels that collect structured log
 * records, scoped timers and child channels with inherited settings.
 */

export type DebugLevel = 'debug' | 'info' | 'warn' | 'error';

export interface DebugRecord {
  level: DebugLevel;
  /** Channel that produced the record, e.g. `app:router`. */
  channel: string;
  message: string;
  /** Extra structured data attached to the record. */
  data?: Record<string, unknown>;
  /** Milliseconds since the channel was created. */
  timestamp: number;
}

export interface DebugOptions {
  /** Minimum level to keep. Default `debug`. */
  level?: DebugLevel;
  /** Clock used for timestamps, injectable for tests. Default `Date.now`. */
  now?: () => number;
  /** Maximum records kept in memory; oldest records are dropped. Default `1000`. */
  limit?: number;
}

const LEVEL_ORDER: Record<DebugLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export class DebugChannel {
  readonly name: string;
  private readonly entries: DebugRecord[] = [];
  private readonly timers = new Map<string, number>();
  private readonly origin: number;
  private readonly level: DebugLevel;
  private readonly now: () => number;
  private readonly limit: number;

  constructor(name: string, options: DebugOptions = {}) {
    this.name = name;
    this.level = options.level ?? 'debug';
    this.now = options.now ?? Date.now;
    this.limit = options.limit ?? 1000;
    this.origin = this.now();
  }

  log(level: DebugLevel, message: string, data?: Record<string, unknown>): this {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[this.level]) return this;
    const record: DebugRecord = {
      level,
      channel: this.name,
      message,
      timestamp: this.now() - this.origin,
    };
    if (data) record.data = data;
    this.entries.push(record);
    if (this.entries.length > this.limit) this.entries.shift();
    return this;
  }

  debug(message: string, data?: Record<string, unknown>): this {
    return this.log('debug', message, data);
  }

  info(message: string, data?: Record<string, unknown>): this {
    return this.log('info', message, data);
  }

  warn(message: string, data?: Record<string, unknown>): this {
    return this.log('warn', message, data);
  }

  error(message: string, data?: Record<string, unknown>): this {
    return this.log('error', message, data);
  }

  /** Starts a named timer. */
  time(label: string): this {
    this.timers.set(label, this.now());
    return this;
  }

  /** Stops a timer, logs its duration and returns it (or `undefined` if unknown). */
  timeEnd(label: string): number | undefined {
    const start = this.timers.get(label);
    if (start === undefined) return undefined;
    this.timers.delete(label);
    const duration = this.now() - start;
    this.log('debug', `${label}: ${duration}ms`);
    return duration;
  }

  /** Creates a channel whose name is prefixed with this channel's name. */
  child(name: string, options: DebugOptions = {}): DebugChannel {
    return new DebugChannel(`${this.name}:${name}`, {
      level: options.level ?? this.level,
      now: options.now ?? this.now,
      limit: options.limit ?? this.limit,
    });
  }

  records(): readonly DebugRecord[] {
    return [...this.entries];
  }

  filter(level: DebugLevel): DebugRecord[] {
    return this.entries.filter((record) => LEVEL_ORDER[record.level] >= LEVEL_ORDER[level]);
  }

  clear(): void {
    this.entries.length = 0;
    this.timers.clear();
  }

  /** Renders every record as one line of text. */
  dump(): string {
    return this.entries
      .map((record) => {
        const data = record.data ? ` ${JSON.stringify(record.data)}` : '';
        const stamp = record.timestamp.toString().padStart(6, '0');
        return `[${stamp}ms] ${record.level.toUpperCase()} ${record.channel} ${record.message}${data}`;
      })
      .join('\n');
  }
}

export function createDebug(name: string, options: DebugOptions = {}): DebugChannel {
  return new DebugChannel(name, options);
}
