/**
 * @quoravel/diagnostics
 *
 * Runtime diagnostics: a levelled log of diagnostic entries, named timers and
 * a summary report that can be attached to bug reports.
 */

export type DiagnosticLevel = 'debug' | 'info' | 'warn' | 'error';

export interface DiagnosticEntry {
  level: DiagnosticLevel;
  message: string;
  at: number;
  context: Record<string, unknown>;
}

export interface TimerResult {
  label: string;
  durationMs: number;
}

export interface DiagnosticReport {
  entries: DiagnosticEntry[];
  timers: TimerResult[];
  counts: Record<DiagnosticLevel, number>;
  generatedAt: number;
}

export interface DiagnosticsOptions {
  now?: () => number;
  /** Maximum entries kept. Default `500`. */
  capacity?: number;
}

export class Diagnostics {
  private readonly entries: DiagnosticEntry[] = [];
  private readonly timers = new Map<string, number>();
  private readonly completedTimers: TimerResult[] = [];
  private readonly now: () => number;
  private readonly capacity: number;

  constructor(options: DiagnosticsOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.capacity = Math.max(1, options.capacity ?? 500);
  }

  debug(message: string, context: Record<string, unknown> = {}): void {
    this.record('debug', message, context);
  }

  info(message: string, context: Record<string, unknown> = {}): void {
    this.record('info', message, context);
  }

  warn(message: string, context: Record<string, unknown> = {}): void {
    this.record('warn', message, context);
  }

  error(message: string, context: Record<string, unknown> = {}): void {
    this.record('error', message, context);
  }

  /** Starts a named timer; `timeEnd` records its duration. */
  time(label: string): void {
    this.timers.set(label, this.now());
  }

  timeEnd(label: string): number | undefined {
    const startedAt = this.timers.get(label);
    if (startedAt === undefined) return undefined;
    this.timers.delete(label);
    const durationMs = this.now() - startedAt;
    this.completedTimers.push({ label, durationMs });
    return durationMs;
  }

  /** Defensive copy of entries, optionally filtered by level. */
  entriesFor(level?: DiagnosticLevel): DiagnosticEntry[] {
    const all = this.entries.map((entry) => ({ ...entry, context: { ...entry.context } }));
    return level === undefined ? all : all.filter((entry) => entry.level === level);
  }

  latest(limit = 10): DiagnosticEntry[] {
    return this.entriesFor().slice(-Math.max(0, limit));
  }

  report(): DiagnosticReport {
    const counts: Record<DiagnosticLevel, number> = { debug: 0, info: 0, warn: 0, error: 0 };
    for (const entry of this.entries) counts[entry.level] += 1;
    return {
      entries: this.entriesFor(),
      timers: this.completedTimers.map((timer) => ({ ...timer })),
      counts,
      generatedAt: this.now(),
    };
  }

  clear(): void {
    this.entries.length = 0;
    this.timers.clear();
    this.completedTimers.length = 0;
  }

  private record(level: DiagnosticLevel, message: string, context: Record<string, unknown>): void {
    this.entries.push({ level, message, at: this.now(), context });
    if (this.entries.length > this.capacity) this.entries.shift();
  }
}

export function createDiagnostics(options: DiagnosticsOptions = {}): Diagnostics {
  return new Diagnostics(options);
}
