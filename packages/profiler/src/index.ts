/**
 * @quoravel/profiler
 *
 * Application profiling: named spans with nesting, aggregate
 * statistics and a JSON-friendly report.
 */

export interface Span {
  name: string;
  /** Milliseconds since the profiler started. */
  start: number;
  /** Milliseconds since the profiler started, filled when the span ends. */
  end: number;
  duration: number;
  /** Nesting depth at which the span was opened. */
  depth: number;
}

export interface SpanStats {
  name: string;
  count: number;
  total: number;
  min: number;
  max: number;
  mean: number;
}

export interface ProfileReport {
  /** Total wall time of the profile, in milliseconds. */
  total: number;
  spans: SpanStats[];
}

export interface ProfilerOptions {
  /** Clock in milliseconds, injectable for tests. Default `Date.now`. */
  now?: () => number;
}

interface OpenSpan {
  name: string;
  start: number;
  depth: number;
}

export class Profiler {
  private readonly now: () => number;
  private readonly origin: number;
  private readonly open: OpenSpan[] = [];
  private readonly closed: Span[] = [];
  private readonly measures = new Map<string, number[]>();

  constructor(options: ProfilerOptions = {}) {
    this.now = options.now ?? Date.now;
    this.origin = this.now();
  }

  start(name: string): this {
    if (!name.trim()) throw new Error('Nama span tidak boleh kosong.');
    this.open.push({ name, start: this.now() - this.origin, depth: this.open.length });
    return this;
  }

  /** Stops the most recent span, or the newest span with the given name. */
  stop(name?: string): Span | undefined {
    const index = name === undefined ? this.open.length - 1 : this.findOpen(name);
    const open = this.open[index];
    if (index < 0 || !open) return undefined;
    this.open.splice(index, 1);
    const end = this.now() - this.origin;
    const span: Span = { name: open.name, start: open.start, end, duration: end - open.start, depth: open.depth };
    this.closed.push(span);
    const durations = this.measures.get(span.name) ?? [];
    durations.push(span.duration);
    this.measures.set(span.name, durations);
    return span;
  }

  /** Times a sync or async task and always closes the span. */
  async measure<T>(name: string, task: () => T | Promise<T>): Promise<T> {
    this.start(name);
    try {
      return await task();
    } finally {
      this.stop(name);
    }
  }

  spans(): Span[] {
    return [...this.closed];
  }

  /** Aggregate statistics per span name, slowest total first. */
  stats(): SpanStats[] {
    return [...this.measures.entries()]
      .map(([name, durations]) => {
        const total = durations.reduce((sum, value) => sum + value, 0);
        return {
          name,
          count: durations.length,
          total,
          min: Math.min(...durations),
          max: Math.max(...durations),
          mean: durations.length === 0 ? 0 : total / durations.length,
        };
      })
      .sort((a, b) => b.total - a.total);
  }

  report(): ProfileReport {
    return { total: this.now() - this.origin, spans: this.stats() };
  }

  reset(): void {
    this.open.length = 0;
    this.closed.length = 0;
    this.measures.clear();
  }

  private findOpen(name: string): number {
    for (let index = this.open.length - 1; index >= 0; index -= 1) {
      if (this.open[index]?.name === name) return index;
    }
    return -1;
  }
}

export function createProfiler(options: ProfilerOptions = {}): Profiler {
  return new Profiler(options);
}

export function formatReport(report: ProfileReport): string {
  const lines = report.spans.map(
    (stats) =>
      `${stats.name.padEnd(24)} ${stats.count.toString().padStart(4)}x total=${stats.total.toFixed(2)}ms mean=${stats.mean.toFixed(2)}ms max=${stats.max.toFixed(2)}ms`,
  );
  return [`total ${report.total.toFixed(2)}ms`, ...lines].join('\n');
}
